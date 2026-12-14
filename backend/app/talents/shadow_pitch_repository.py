"""SQL for changing a Shadow XI's formation. Values are always passed as parameters.

`user_id` is always the signed-in person's own. Call inside a transaction that
holds shadow_repository.lock_scout.
"""


def placements(connection, user_id):
    """{slot: profile_id} of everyone on the pitch, hidden players too: they move
    by the same rule, so that they are in a real slot when they reappear."""
    return dict(connection.execute(
        "SELECT slot, profile_id FROM talents.shadow_saves "
        "WHERE user_id = %s AND slot IS NOT NULL ORDER BY created_at, profile_id",
        (user_id,),
    ).fetchall())


def set_formation(connection, *, user_id, formation, slots):
    """Store the formation with the players where `slots` puts them. Everyone
    else stays saved, without a slot."""
    # All off first: one slot at a time could meet someone not yet moved.
    connection.execute(
        "UPDATE talents.shadow_saves SET slot = NULL WHERE user_id = %s AND slot IS NOT NULL",
        (user_id,),
    )
    for slot, profile_id in slots.items():
        connection.execute(
            "UPDATE talents.shadow_saves SET slot = %s WHERE user_id = %s AND profile_id = %s",
            (slot, user_id, profile_id),
        )
    connection.execute(
        "INSERT INTO talents.shadow_xis (user_id, formation) VALUES (%s, %s) "
        "ON CONFLICT (user_id) DO UPDATE SET formation = EXCLUDED.formation, updated_at = now()",
        (user_id, formation),
    )
