# Web Snake (parked)

The start of a hostable, Spotify-connected version of the Snake game. It isn't deployed or linked from the
portfolio. Create/join rooms and the leaderboard routes exist; the game itself doesn't run in the browser yet.

- Pages: `snake.html`, `snake-play.html`
- API: `api/snake/`
- Database: `db/snake-schema.sql`
- Design notes: [docs/snake/README.md](docs/snake/README.md)

To run it: `npm install`, then `vercel dev` from this folder with `DATABASE_URL` set.
To preview just the pages: `python3 -m http.server 8000`, then open `/snake.html`.
