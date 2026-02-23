const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Simple ping-pong game state
const games = {};
const clients = new Map();

wss.on('connection', (ws) => {
  const id = Math.random().toString(36).slice(2, 8);
  clients.set(ws, { id, game: null });
  ws.send(JSON.stringify({ type: 'welcome', id }));

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'join') {
        // Find or create a game
        let gameId = Object.keys(games).find(g => games[g].players.length < 2);
        if (!gameId) {
          gameId = 'game-' + Math.random().toString(36).slice(2, 8);
          games[gameId] = { players: [], ball: { x: 50, y: 50, dx: 2, dy: 1 }, scores: [0, 0] };
        }
        const game = games[gameId];
        const playerNum = game.players.length;
        game.players.push({ ws, id, paddle: 50, num: playerNum });
        clients.get(ws).game = gameId;
        ws.send(JSON.stringify({ type: 'joined', gameId, player: playerNum }));
        if (game.players.length === 2) {
          game.players.forEach(p => p.ws.send(JSON.stringify({ type: 'start', gameId })));
        }
      } else if (msg.type === 'paddle') {
        const gameId = clients.get(ws)?.game;
        if (gameId && games[gameId]) {
          const player = games[gameId].players.find(p => p.ws === ws);
          if (player) player.paddle = msg.y;
        }
      }
    } catch {}
  });

  ws.on('close', () => {
    const info = clients.get(ws);
    if (info?.game && games[info.game]) {
      games[info.game].players = games[info.game].players.filter(p => p.ws !== ws);
      if (games[info.game].players.length === 0) delete games[info.game];
    }
    clients.delete(ws);
  });
});

// Game loop - update ball position
setInterval(() => {
  for (const [gameId, game] of Object.entries(games)) {
    if (game.players.length !== 2) continue;
    game.ball.x += game.ball.dx;
    game.ball.y += game.ball.dy;
    // Bounce off top/bottom
    if (game.ball.y <= 0 || game.ball.y >= 100) game.ball.dy *= -1;
    // Check paddles
    if (game.ball.x <= 5) {
      if (Math.abs(game.ball.y - game.players[0].paddle) < 15) {
        game.ball.dx *= -1;
      } else {
        game.scores[1]++;
        game.ball = { x: 50, y: 50, dx: 2, dy: (Math.random() - 0.5) * 3 };
      }
    }
    if (game.ball.x >= 95) {
      if (Math.abs(game.ball.y - game.players[1].paddle) < 15) {
        game.ball.dx *= -1;
      } else {
        game.scores[0]++;
        game.ball = { x: 50, y: 50, dx: -2, dy: (Math.random() - 0.5) * 3 };
      }
    }
    // Broadcast state
    const state = { type: 'state', ball: game.ball, paddles: game.players.map(p => p.paddle), scores: game.scores };
    game.players.forEach(p => { try { p.ws.send(JSON.stringify(state)); } catch {} });
  }
}, 33); // ~30fps

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => console.log("Pong game running on port " + PORT));