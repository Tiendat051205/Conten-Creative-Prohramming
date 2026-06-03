const express = require('express');
const path = require('path');
const app = express();
const PORT = 3000;

// Middleware để phục vụ file tĩnh
app.use(express.static(__dirname));

// Route chính
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Route cho các file trong thư mục frontend (nếu cần)
app.get('/frontend/:type/:file', (req, res) => {
    res.sendFile(path.join(__dirname, 'frontend', req.params.type, req.params.file));
});

// Khởi động server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`
╔════════════════════════════════════════════╗
║     🎵 SOUND SCULPTURE SERVER 🎵          ║
╠════════════════════════════════════════════╣
║  Server đang chạy tại:                    ║
║  👉 http://localhost:${PORT}               ║
║                                            ║
║  Kiểm tra file:                           ║
║  ✅ index.html                            ║
║  ✅ CSS/JS đã sẵn sàng                    ║
╚════════════════════════════════════════════╝
    `);
});