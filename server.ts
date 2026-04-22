import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import multer from 'multer';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' }
});

const PORT = 3000;
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const PUBLIC_DIR = path.join(__dirname, 'public');

// Ensure uploads dir exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Ensure public dir exists
if (!fs.existsSync(PUBLIC_DIR)) {
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
}

app.use(cors());
app.use(express.json());

// Serve static files
app.use(express.static(PUBLIC_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));

// Setup multer for image upload
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, 'scan-' + uniqueSuffix + ext);
  }
});

const upload = multer({ storage });

// API: Get all images
app.get('/api/images', (req, res) => {
  fs.readdir(UPLOADS_DIR, (err, files) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ error: 'Failed to read uploads directory' });
    }
    // Filter out non-images optionally, then respond with URLs
    const images = files.filter(f => f.match(/\.(jpg|jpeg|png|gif|webp)$/i))
                        .map(f => `/uploads/${f}`)
                        .sort().reverse(); // Show newest first
    res.json(images);
  });
});

// API: Upload image
app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No image uploaded' });
  }
  
  const imageUrl = `/uploads/${req.file.filename}`;
  // Emit to all clients
  io.emit('new-image', imageUrl);
  
  res.json({ success: true, url: imageUrl });
});

// API: Delete image
app.delete('/api/images/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!filename.match(/^[a-zA-Z0-9.\-_]+$/)) {
    return res.status(400).json({ error: 'Invalid filename' });
  }
  const filepath = path.join(UPLOADS_DIR, filename);
  
  fs.unlink(filepath, (err) => {
    if (err) {
      console.error('Lỗi khi xóa file:', err);
      return res.status(500).json({ error: 'Failed to delete file' });
    }
    // You could emit an event here to tell other clients it was deleted, 
    // but the requester is deleting it from their own view anyway
    io.emit('deleted-image', `/uploads/${filename}`);
    res.json({ success: true });
  });
});

// Explicit routes for the HTML files just in case
app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'desktop.html'));
});

app.get('/mobile', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'mobile.html'));
});

// Helper to get local IP address
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const interfaceName in interfaces) {
    const iface = interfaces[interfaceName];
    if (!iface) continue;
    for (const alias of iface) {
      if (alias.family === 'IPv4' && alias.address !== '127.0.0.1' && !alias.internal) {
        return alias.address;
      }
    }
  }
  return 'localhost';
}

httpServer.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP();
  console.log(`\n======================================================`);
  console.log(` SERVER RUNNING `);
  console.log(`======================================================`);
  console.log(`- Desktop / Server URL: http://localhost:${PORT}`);
  console.log(`- Mobile Link:          http://${ip}:${PORT}/mobile`);
  console.log(`======================================================\n`);
});
