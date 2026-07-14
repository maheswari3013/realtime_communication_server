const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Load environment variables
dotenv.config();

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

// Port and configurations
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'rtc-collab-secret-key-24680';
const MONGODB_URI = process.env.MONGODB_URI;

// Middleware
app.use(cors());
app.use(express.json());

// Ensure uploads folder exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}
app.use('/uploads', express.static(uploadsDir));

// Import Models & Middleware
const User = require('./models/User');
const Room = require('./models/Room');
const { authenticateToken } = require('./middleware/auth');

// --- DATABASE CONNECTION ---
mongoose.connect(MONGODB_URI)
  .then(() => console.log('Connected to MongoDB successfully!'))
  .catch(err => console.error('MongoDB connection error:', err));

// --- MULTER FILE UPLOAD STORAGE ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Generate unique name keeping extension
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// --- REST API ENDPOINTS ---

// Registration
app.post('/api/auth/register', async (req, res) => {
  const { username, password, display_name } = req.body;

  if (!username || !password || !display_name) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  const cleanUsername = username.trim().toLowerCase();
  if (cleanUsername.length < 3 || cleanUsername.includes(' ')) {
    return res.status(400).json({ error: 'Username must be at least 3 characters and contain no spaces' });
  }

  try {
    const existingUser = await User.findOne({ username: cleanUsername });
    if (existingUser) {
      return res.status(400).json({ error: 'Username already taken' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const gradients = [
      "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
      "linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)",
      "linear-gradient(135deg, #f6d365 0%, #fda085 100%)",
      "linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 100%)",
      "linear-gradient(135deg, #d4fc79 0%, #96e6a1 100%)",
      "linear-gradient(135deg, #84fab0 0%, #8fd3f4 100%)",
      "linear-gradient(135deg, #fccb90 0%, #d57eeb 100%)"
    ];
    const randomGradient = gradients[Math.floor(Math.random() * gradients.length)];

    const user = await User.create({
      username: cleanUsername,
      passwordHash,
      displayName: display_name.trim(),
      avatarColor: randomGradient
    });

    const token = jwt.sign({ id: user._id, username: cleanUsername }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({
      token,
      user: {
        id: user._id,
        username: cleanUsername,
        display_name: user.displayName,
        avatar_color: user.avatarColor
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  const cleanUsername = username.trim().toLowerCase();

  try {
    const user = await User.findOne({ username: cleanUsername });
    if (!user) {
      return res.status(400).json({ error: 'Invalid username or password' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid username or password' });
    }

    const token = jwt.sign({ id: user._id, username: cleanUsername }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      token,
      user: {
        id: user._id,
        username: cleanUsername,
        display_name: user.displayName,
        avatar_color: user.avatarColor
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// Get Me
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json({
      id: user._id,
      username: user.username,
      display_name: user.displayName,
      avatar_color: user.avatarColor
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// Create Room
app.post('/api/rooms', authenticateToken, async (req, res) => {
  const { name, roomId } = req.body;

  if (!name || !roomId) {
    return res.status(400).json({ error: 'Room name and ID are required' });
  }

  const cleanRoomId = roomId.trim().toLowerCase();
  if (cleanRoomId.length < 3 || cleanRoomId.includes(' ')) {
    return res.status(400).json({ error: 'Room ID must be at least 3 characters and contain no spaces' });
  }

  try {
    const existingRoom = await Room.findOne({ roomId: cleanRoomId });
    if (existingRoom) {
      return res.status(400).json({ error: 'Room ID already exists' });
    }

    const room = await Room.create({
      roomId: cleanRoomId,
      name: name.trim(),
      creator: req.user.id
    });

    res.status(201).json({
      id: room.roomId,
      name: room.name
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// Verify Room Exists
app.get('/api/rooms/:id', authenticateToken, async (req, res) => {
  try {
    const room = await Room.findOne({ roomId: req.params.id.trim().toLowerCase() });
    if (!room) return res.status(404).json({ error: 'Room not found' });

    res.json({
      id: room.roomId,
      name: room.name
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error' });
  }
});

// Upload File Share Asset
app.post('/api/upload', authenticateToken, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  // Create file download link
  const fileUrl = `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;
  res.json({
    url: fileUrl,
    filename: req.file.originalname,
    size: req.file.size
  });
});

// --- SOCKET.IO SIGNALING & COLLABORATION EVENT HANDLING ---

// Keep track of room participants (sockets mapped to rooms)
// roomSockets = { roomId: { socketId: { userId, displayName, avatarColor } } }
const roomParticipants = {};

io.on('connection', (socket) => {
  console.log('Socket connected:', socket.id);

  // User joins a video room
  socket.on('join-room', ({ roomId, user }) => {
    socket.join(roomId);
    socket.roomId = roomId;
    socket.user = user;

    if (!roomParticipants[roomId]) {
      roomParticipants[roomId] = {};
    }

    // Get list of existing peers in this room before adding this new one
    const existingPeers = Object.keys(roomParticipants[roomId]).map(socketId => ({
      socketId,
      user: roomParticipants[roomId][socketId]
    }));

    // Register this user's socket details
    roomParticipants[roomId][socket.id] = {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      avatar_color: user.avatar_color
    };

    console.log(`User @${user.username} joined room: ${roomId}. Active sockets count:`, Object.keys(roomParticipants[roomId]).length);

    // 1. Send back the list of existing sockets in the room to the joining client
    socket.emit('peers-list', existingPeers);

    // 2. Broadcast to other active peers in the room that a new user joined
    socket.to(roomId).emit('peer-connected', {
      socketId: socket.id,
      user: roomParticipants[roomId][socket.id]
    });
  });

  // Relay WebRTC SDP Offer / Answer
  socket.on('relay-SDP', ({ targetSocketId, sdp }) => {
    io.to(targetSocketId).emit('receive-SDP', {
      senderSocketId: socket.id,
      sdp
    });
  });

  // Relay WebRTC ICE Candidate
  socket.on('relay-ICE', ({ targetSocketId, candidate }) => {
    io.to(targetSocketId).emit('receive-ICE', {
      senderSocketId: socket.id,
      candidate
    });
  });

  // Relay Chat Messages
  socket.on('chat-message', (messageData) => {
    if (socket.roomId) {
      // Broadcast chat message to other room participants
      socket.to(socket.roomId).emit('chat-message', {
        senderId: socket.id,
        user: socket.user,
        message: messageData.message,
        file: messageData.file, // Optional file attachment
        timestamp: new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
      });
    }
  });

  // Whiteboard Canvas Synced Draw events
  socket.on('draw-line', (drawData) => {
    if (socket.roomId) {
      socket.to(socket.roomId).emit('draw-line', drawData);
    }
  });

  // Clear whiteboard broadcast
  socket.on('clear-whiteboard', () => {
    if (socket.roomId) {
      socket.to(socket.roomId).emit('clear-whiteboard');
    }
  });

  // Handle socket disconnection
  socket.on('disconnect', () => {
    console.log('Socket disconnected:', socket.id);
    const roomId = socket.roomId;
    
    if (roomId && roomParticipants[roomId]) {
      // Delete participant records
      delete roomParticipants[roomId][socket.id];
      
      // Clean up room object if empty
      if (Object.keys(roomParticipants[roomId]).length === 0) {
        delete roomParticipants[roomId];
      } else {
        // Broadcast disconnection to other participants
        socket.to(roomId).emit('peer-disconnected', {
          socketId: socket.id,
          user: socket.user
        });
      }
    }
  });
});

// Start Server
server.listen(PORT, () => {
  console.log(`Express & WebSockets Server running on port ${PORT}`);
});
