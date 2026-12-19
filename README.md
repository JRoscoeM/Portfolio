# Portfolio Monorepo

This repository contains the source for my portfolio site and its projects

Anyone may use this code as the wish as long as the project it's used for is also open-source according to GPLv3

Each application remains independently buildable. The repository shares presentation,
contracts, documentation, and CI conventions without forcing every project into one
language or runtime.

## Applications

Deployed, each as its own Vercel project:

- `apps/portfolio`: the portfolio site
- `apps/tracker`: Daily Log, the habit and workout tracker
- `apps/recipes`: Django recipe-sharing application (Group Cookbook)

Not deployed (see [archive/README.md](archive/README.md)):

- `archive/spreadsheet`: C# spreadsheet engine and Blazor WebAssembly frontend
- `archive/snake`: C# and Blazor Snake application, plus notes for a web version
- `archive/sprite-editor`: C++/Qt sprite editor

## Database ownership

Each set of tables has one migration owner:

- Django migrations own the recipe and Django authentication tables.
- `apps/tracker/db/migrations/` owns the tracker tables.

Hand-written SQL must not redefine tables already managed by Django.
