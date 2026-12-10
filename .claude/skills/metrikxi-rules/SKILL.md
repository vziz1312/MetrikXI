---
name: metrikxi-rules
description: Workflow and safety rules. Use for every task in MetrikXI.
---
- Read the files and run git status before changing anything.
- Explain the plan first. Build one small feature at a time.
- Say which file changes, where, and whether it is new. Teach me the code.
- One branch per feature. 
- Never run git add, commit, push, merge, tag or branch. I do Git myself. Give me the commands instead.
- Run tests and show the result. Never claim untested work works.
- No new dependency without asking. Free tools only.
- Never invent player statistics.
- Talent data is self-reported: label it so, and never mix it with data
  from another source or present it as measured.
- Under-18 players need guardian approval. Never expose contacts.
- Never commit secrets, .env files or database files.
- Never add Claude, AI or co-author references to commit messages
  or pull requests: no "Co-Authored-By", session links or
  "Generated with" lines. This applies to suggested git commands too.