"""The quiz rules. Pure: no database."""

import pytest

from app.talents import quiz_rules


@pytest.mark.parametrize("answer", ["box", "wing", "middle", "back"])
def test_each_drawn_answer_is_accepted(answer):
    assert quiz_rules.clean_answers({"alive": answer}) == []


def test_no_answers_is_fine():
    assert quiz_rules.clean_answers({}) == []


def test_there_is_only_the_one_drawn_question():
    assert list(quiz_rules.QUESTIONS) == ["alive"]


@pytest.mark.parametrize("bad", ["", "Wing", "striker", None, 1, ["wing"], {"a": 1}])
def test_an_unknown_answer_is_named_by_its_question(bad):
    [(field, checked)] = quiz_rules.clean_answers({"alive": bad})

    assert (field, checked.error) == ("alive", quiz_rules.UNKNOWN_ANSWER)


def test_unknown_questions_are_one_problem_that_repeats_nothing_sent():
    problems = quiz_rules.clean_answers({"SECRET": "wing", "OTHER": "box"})

    assert [(field, checked.error) for field, checked in problems] == [
        ("answers", quiz_rules.UNKNOWN_QUESTION)
    ]


def test_every_code_has_a_sentence():
    for code in (quiz_rules.UNKNOWN_QUESTION, quiz_rules.UNKNOWN_ANSWER):
        assert quiz_rules.message(code)


def test_only_answers_the_quiz_still_has_are_known():
    stored = {"alive": "wing", "foot": "left"}

    assert quiz_rules.known(stored) == {"alive": "wing"}
    assert quiz_rules.known({"alive": "retired_answer"}) == {}
