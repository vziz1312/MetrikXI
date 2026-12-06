"""Open talent: self-reported player profiles.

Kept apart from the Pro database code on purpose. Nothing here reads a Pro
table, and nothing in the Pro code imports this package.

The modules in this step are pure rules: no SQL and no web code, so each can be
tested on its own.
"""
