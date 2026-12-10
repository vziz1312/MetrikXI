"""Rules for Pick your side, the quiz. Pure: no database.

Only the keys are here; the words are the frontend's. An answer is the player's
own pick, not a measurement, and it is private to them.

Only one question is drawn (features/Quiz). Another one is added here, with its
words in the frontend: the table needs no change.
"""

from app.talents.checked import Checked

# Question key: its answer keys, in the order they are drawn.
QUESTIONS = {
    "alive": ("box", "wing", "middle", "back"),  # "Where do you feel alive?"
}

UNKNOWN_QUESTION = "unknown_question"
UNKNOWN_ANSWER = "unknown_answer"

MESSAGES = {
    UNKNOWN_QUESTION: "This question is not in the quiz.",
    UNKNOWN_ANSWER: "Choose one of the answers.",
}


def message(code):
    return MESSAGES[code]


def clean_answers(values):
    """A list of (field, Checked) pairs: one for each problem, or [] if all is well.

    `values` is the object that was sent: question key to answer key. A field names
    a question only if the quiz has it, so nothing a person typed is sent back.
    """
    problems = []
    for question, answer in values.items():
        if question not in QUESTIONS:
            problem = ("answers", Checked(None, UNKNOWN_QUESTION))
        elif not isinstance(answer, str) or answer not in QUESTIONS[question]:
            problem = (question, Checked(None, UNKNOWN_ANSWER))
        else:
            continue
        if problem not in problems:  # many unknown questions are one problem
            problems.append(problem)
    return problems


def known(values):
    """Only the answers the quiz still has, in the quiz's own order."""
    return {
        question: values[question]
        for question, answers in QUESTIONS.items()
        if values.get(question) in answers
    }
