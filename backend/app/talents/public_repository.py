"""SQL for reading other people's profiles. Values are always passed as parameters.

Every function takes the read-only connection (get_connection). The list and the
detail share VISIBLE, so a profile cannot be hidden from one and shown by the
other. Only the columns named here are read; the date of birth comes back only
so that the caller can work out an age.
"""

from psycopg import sql
from psycopg.rows import dict_row

# Which profiles can be seen at all, checked on every read, never remembered:
# - the profile is published (written out, not a parameter, so that the partial
#   indexes on published profiles can be used);
# - the account is not disabled;
# - the person is 18 or over today. born_by is the latest date of birth that is.
VISIBLE = (
    "p.status = 'published' AND u.disabled_at IS NULL AND u.date_of_birth <= %(born_by)s"
)

_FROM = (
    "FROM talents.profiles p "
    "JOIN accounts.users u ON u.user_id = p.user_id "
    "LEFT JOIN talents.signals s ON s.profile_id = p.profile_id"
)

_COLUMNS = (
    "p.public_id, p.display_name, p.position, p.secondary_positions, p.strong_foot, "
    "p.city, p.country, p.current_club, u.date_of_birth"
)

_HAS_CLIP = "EXISTS (SELECT 1 FROM talents.clip_links c WHERE c.profile_id = p.profile_id)"
_OPEN_TO_TRIALS = "COALESCE(s.open_to_trials, false)"  # no signal means no

# One word of a name search. The word is lowercased and unaccented like
# search_name, THEN \ % _ are escaped so they are ordinary characters. The order
# matters: unaccent turns some look-alikes into these very signs.
# (%% is how psycopg writes a literal % sign.)
_NAME_WORD = r"""
    p.search_name LIKE '%%' || replace(replace(replace(
        lower(unaccent({word})), '\', '\\'), '%%', '\%%'), '_', '\_') || '%%'
"""


def list_query(*, born_by, born_after=None, positions=None, group=None, foot=None,
               countries=None, city=None, open_to_trials=None, has_clip=None, words=(),
               limit, offset):
    """The list statement and its parameters. None means "do not filter on this".

    born_by also carries the youngest age asked for (never below 18); born_after
    carries the oldest.
    """
    params = {"born_by": born_by, "limit": limit, "offset": offset}
    conditions = [VISIBLE]

    def add(condition, **values):
        conditions.append(condition)
        params.update(values)

    if born_after is not None:
        add("u.date_of_birth > %(born_after)s", born_after=born_after)
    if positions is not None:
        add("p.position = %(position)s", position=positions)
    if group is not None:
        add("p.position_group = %(group)s", group=group)
    if foot is not None:
        add("p.strong_foot = %(foot)s", foot=foot)
    if countries is not None:
        add("p.country = ANY(%(countries)s)", countries=list(countries))
    if city is not None:
        add("lower(unaccent(p.city)) = lower(unaccent(%(city)s))", city=city)
    if open_to_trials is not None:
        add(_OPEN_TO_TRIALS + " = %(open_to_trials)s", open_to_trials=open_to_trials)
    if has_clip is not None:
        add(_HAS_CLIP + " = %(has_clip)s", has_clip=has_clip)

    where = [sql.SQL(condition) for condition in conditions]
    # Every word must be in the name, in any order.
    for number, word in enumerate(words):
        key = f"word_{number}"
        params[key] = word
        where.append(sql.SQL(_NAME_WORD).format(word=sql.Placeholder(key)))

    query = sql.SQL(
        "SELECT {columns}, {trials} AS open_to_trials, {clip} AS has_clip {source} "
        "WHERE {where} ORDER BY p.published_at DESC, p.profile_id "
        "LIMIT %(limit)s OFFSET %(offset)s"
    ).format(
        columns=sql.SQL(_COLUMNS), trials=sql.SQL(_OPEN_TO_TRIALS), clip=sql.SQL(_HAS_CLIP),
        source=sql.SQL(_FROM), where=sql.SQL(" AND ").join(where),
    )
    return query, params


def list_profiles(connection, **filters):
    query, params = list_query(**filters)
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, params).fetchall()


# Who may be compared with a player: anyone visible, other than the player, whose
# main or other positions include one of the player's group. A main goalkeeper is
# never compared. public_link is not asked: only discoverers reach this.
_CANDIDATES = (
    f"SELECT {_COLUMNS}, p.pace, p.dribbling, p.passing, p.finishing, p.physical "
    f"{_FROM} WHERE {VISIBLE} AND p.public_id <> %(public_id)s AND p.position <> 'GK' "
    "AND (p.position = ANY(%(codes)s) OR p.secondary_positions && %(codes)s::text[])"
)


def twin_candidates_query(*, public_id, codes, born_by, born_after=None, born_from=None,
                          countries=None, has_clip=False):
    """The candidates statement and its parameters.

    born_after and born_from carry the age filter: born later than the first,
    and on or before the second.
    """
    params = {"public_id": public_id, "codes": list(codes), "born_by": born_by}
    query = _CANDIDATES

    if born_after is not None:
        query += " AND u.date_of_birth > %(born_after)s"
        params["born_after"] = born_after
    if born_from is not None:
        query += " AND u.date_of_birth <= %(born_from)s"
        params["born_from"] = born_from
    if countries is not None:
        query += " AND p.country = ANY(%(countries)s)"
        params["countries"] = list(countries)
    if has_clip:
        query += " AND " + _HAS_CLIP

    # Newest first, so that equal scores keep this order.
    return query + " ORDER BY p.published_at DESC, p.profile_id", params


def twin_candidates(connection, **filters):
    query, params = twin_candidates_query(**filters)
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, params).fetchall()


# Who may be suggested for a Shadow XI slot: anyone visible, in one of the slot's
# main positions, whom this person has not saved. public_link is not asked: only
# discoverers reach this.
_SHADOW_CANDIDATES = (
    f"SELECT {_COLUMNS}, p.pace, p.dribbling, p.passing, p.finishing, p.physical "
    f"{_FROM} WHERE {VISIBLE} AND p.position = ANY(%(codes)s) AND NOT EXISTS "
    "(SELECT 1 FROM talents.shadow_saves x "
    "WHERE x.user_id = %(user_id)s AND x.profile_id = p.profile_id) "
    "ORDER BY p.published_at DESC, p.profile_id"  # newest first
)


def shadow_candidates(connection, *, user_id, codes, born_by):
    params = {"user_id": user_id, "codes": list(codes), "born_by": born_by}
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_SHADOW_CANDIDATES, params).fetchall()


# One statement, so the profile, its signal and its clips are all from the same
# moment: an unpublish cannot land between them.
_DETAIL = (
    f"SELECT {_COLUMNS}, p.height_cm, p.pace, p.dribbling, p.passing, p.finishing, "
    "p.physical, p.bio, s.status, COALESCE(s.play_areas, '{}') AS play_areas, s.available_from, "
    f"{_OPEN_TO_TRIALS} AS open_to_trials, "
    "(SELECT COALESCE(json_agg(json_build_object('url', c.url, 'platform', c.platform) "
    "ORDER BY c.slot), '[]') FROM talents.clip_links c "
    "WHERE c.profile_id = p.profile_id) AS clips "
    f"{_FROM} WHERE p.public_id = %(public_id)s AND {VISIBLE} "
    "AND (p.public_link OR %(discoverer)s)"
)


def get_published(connection, *, public_id, born_by, discoverer):
    """The profile if this caller may see it, else None. It does not say why not.

    discoverer is access.can_discover for the caller. It only opens a profile
    whose public link is off; it never opens a draft, a minor or a disabled account.
    """
    params = {"public_id": public_id, "born_by": born_by, "discoverer": discoverer}
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(_DETAIL, params).fetchone()
