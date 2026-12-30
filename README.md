# Read the Room

A phone-browser party game. Answer a yes/no question honestly, then guess what percentage of everyone else said yes. The closer you are, the more you score (0 to 100).

## Why this game
- It's about your colleagues, so the reveal starts conversations. Trivia mostly rewards whoever knows the most.
- A round needs one tap and one slider, so nobody needs a tutorial.
- It gets more interesting with more players.

## Rules
- **Team game:** 6 rounds, highest total wins. 3 players minimum.
- **Office knockout:** the lower half of each round goes out until 4 or fewer remain, then a 3-round final from zero. Knocked-out players still vote, so they stay involved and shape the result.

## Choices
- **Node, `ws`, plain HTML:** no build step, and small enough to explain line by line.
- **Server is the authority:** timers and scoring run on the server, so phones can't change scores.
- **Own vote excluded from your target:** you can't improve your guess by how you vote.
- **Rejoin:** refreshing the page keeps your seat.

## Limits and next steps
- Rooms live in memory on one server, so a restart ends games. Redis would fix that and allow more servers.
- Individual votes are never sent to other phones, but in very small groups results can hint at them.
- Next: custom question packs, department-vs-department play, a big-screen view.

## Run
`npm install && npm start`, then open http://localhost:3000
