"""Direct tests of the similarity rules and maths. No database. Numbers are invented."""

import pytest

from app.services import similarity


def player(player_id=1, goals=0.0, assists=0.0, appearances=100, position="Attack"):
    return {"player_id": player_id, "goals_per_appearance": goals,
            "assists_per_appearance": assists, "appearances": appearances,
            "position": position}


def test_distance_and_score_by_hand():
    # Differences 0.3 and 0.4 make a 3-4-5 triangle: distance 0.5, score 1 / 1.5.
    distance = similarity.distance_between(player(goals=0.5, assists=0.6),
                                           player(goals=0.2, assists=0.2))

    assert distance == pytest.approx(0.5)
    assert similarity.similarity_score(distance) == pytest.approx(2 / 3)


def test_identical_rates_score_one():
    [result] = similarity.rank_similar(player(1, 0.25, 0.1), [player(2, 0.25, 0.1)], 10)

    assert (result["distance"], result["similarity"], result["rank"]) == (0.0, 1.0, 1)


def test_closest_first_and_limit():
    candidates = [player(2, goals=0.9), player(3, goals=0.1), player(4, goals=0.5)]

    results = similarity.rank_similar(player(), candidates, 2)

    assert [(r["rank"], r["player_id"]) for r in results] == [(1, 3), (2, 4)]


def test_ties_go_to_more_appearances_then_lower_id():
    candidates = [player(4), player(3), player(5, appearances=300)]

    results = similarity.rank_similar(player(), candidates, 10)

    assert [r["player_id"] for r in results] == [5, 3, 4]


def test_no_candidates():
    assert similarity.rank_similar(player(), [], 10) == []


@pytest.mark.parametrize("position", similarity.OUTFIELD_POSITIONS)
def test_outfield_player_with_exactly_100_appearances_is_comparable(position):
    similarity.check_comparable(player(position=position, appearances=100))


@pytest.mark.parametrize("changes, message", [
    ({"position": "Goalkeeper"}, "does not cover goalkeepers"),
    ({"position": "Goalkeeper", "appearances": 3}, "does not cover goalkeepers"),
    ({"position": None}, "needs a known position"),
    ({"appearances": 99}, "this player has 99"),
    ({"appearances": None}, "this player has 0"),
])
def test_not_comparable(changes, message):
    with pytest.raises(similarity.NotComparable, match=message):
        similarity.check_comparable({**player(), **changes})
