# MetrikXI

Football scouting for players outside the professional system. A player builds a profile; scouts search the published profiles.

**MetrikXI is in development. It is not live: it runs only on your own computer.**

## What it is today

- **Open talent profiles are self-reported.** The player writes them and MetrikXI does not check or measure what they say. The site labels them "self-reported".
- **Adults only.** You must be 18 or over to use MetrikXI. The date of birth given at sign-up is not checked against an ID. An account found to be under 18 is removed. Sign-up asks the person to agree to the Rules and the Privacy notice, and stores which version of the notice they accepted, and when.
- **Scouts are verified by hand.** Before searching, a scout confirms their email and the owner verifies them with a command. A published profile can also be opened by anyone who has its link, unless the player turns the link off.
- **Contact requests.** A verified scout can ask a player for contact. The player accepts, declines, or reports the request and blocks the scout. After accepting, the player may share a contact with that scout and stop later. A player whose signal is "Not right now" gets no new requests; older ones can still be answered. A profile never shows the player's email or date of birth.
- **Not built:** messages, a notification bell, a setting to turn the request emails off, and dashboards. Request emails are sent only while the mail server is on your own computer.

Built with Angular, FastAPI and PostgreSQL (in Docker).

## Run it

On Windows, with [Docker Desktop](https://www.docker.com/products/docker-desktop/), [uv](https://docs.astral.sh/uv/) and Node.js (22.22.3 or later in 22, 24.15 or later in 24, or 26 or later).

Get the code, then go into its folder, called the project root below:

```powershell
git clone https://github.com/vziz1312/MetrikXI.git
cd MetrikXI
```

Once, in PowerShell, from the project root:

```powershell
cd backend
uv venv --python 3.14 .venv
uv pip install -r requirements.txt
Copy-Item .env.example .env    # skip if you already have one
notepad .env                   # make the two changes listed below, save and close
docker compose up -d --wait
.\.venv\Scripts\python.exe -m app.migrations
cd ..\frontend
npm install
cd ..
```

The two changes in `.env`:

- Replace `change-me` in `POSTGRES_PASSWORD=change-me` with your own password (letters and numbers only).
- Remove the `# ` in front of `COOKIE_SECURE=false`, so the sign-in cookie works over plain http on your own computer.

`npm install` may warn that some packages have install scripts "not yet covered by allowScripts". The build and the unit tests work without approving them.

Then, each time, with Docker Desktop running:

```powershell
.\dev.cmd
```

It starts the database, the website (http://localhost:4200) and the API (port 8000). Emails the app sends stay on your computer: read them at http://127.0.0.1:8025.

For test accounts, verifying a scout, handling reports and backups, see [backend/README.md](backend/README.md).

## Test it

Backend, from the project root, with the database running. The tests use only the `metrikxi_test` database and take several minutes (about seven on the author's computer):

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
```

Frontend, from the project root:

```powershell
cd frontend
npm test -- --watch=false    # unit tests
npm run design:check         # compares the pages with the design; needs Chrome or Edge
npm run build                # production build
```

## Design and decisions

- [design/canvas-spec](design/canvas-spec): the drawn screens the pages are built from.
- [design/APPROVED-DIFFERENCES.md](design/APPROVED-DIFFERENCES.md): every place the site differs from them, and why.
- [PRODUCT.md](PRODUCT.md): what is built, what comes next and the decisions behind it.

An earlier part of MetrikXI, a database of professional players, was removed. It is archived under the tag `archive/pro-database`.

## Author

Mohamed Aziz Mghirbi ([@vziz1312](https://github.com/vziz1312))
