const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const rooms = {};

function generateRoomCode() {
    let code;
    do {
        code = Math.floor(1000 + Math.random() * 9000).toString();
    } while (rooms[code]);
    return code;
}

function getPublicRoomState(room) {
    const totalVotes = room.options.reduce((sum, opt) => sum + opt.votes, 0);
    return {
        code: room.code,
        question: room.question,
        options: room.options,
        totalVotes,
        isOpen: room.isOpen,
        participantCount: Object.keys(room.participants).length
    };
}

io.on('connection', (socket) => {
    // Host membuat ruang polling baru
    socket.on('createPoll', ({ question, options }) => {
        const cleanQuestion = (question || '').trim().slice(0, 160) || 'Pertanyaan Tanpa Judul';
        const cleanOptions = (options || [])
            .map((opt) => (opt || '').trim().slice(0, 80))
            .filter((opt) => opt.length > 0)
            .slice(0, 4);

        if (cleanOptions.length < 2) {
            socket.emit('errorMsg', 'Masukkan minimal 2 pilihan jawaban!');
            return;
        }

        const code = generateRoomCode();
        rooms[code] = {
            code,
            hostId: socket.id,
            question: cleanQuestion,
            options: cleanOptions.map((text) => ({ text, votes: 0 })),
            voters: {},
            participants: {},
            isOpen: true
        };

        socket.join(code);
        socket.data.roomCode = code;
        socket.data.role = 'HOST';

        socket.emit('joinedAsHost', getPublicRoomState(rooms[code]));
    });

    // Peserta / siswa bergabung menggunakan kode 4 digit
    socket.on('joinPoll', ({ roomCode, nickname }) => {
        const code = (roomCode || '').trim();
        const name = (nickname || '').trim().slice(0, 20) || 'Peserta';
        const room = rooms[code];

        if (!room) {
            socket.emit('errorMsg', 'Kode room 4 digit tidak ditemukan!');
            return;
        }

        room.participants[socket.id] = name;
        socket.join(code);
        socket.data.roomCode = code;
        socket.data.role = 'VOTER';

        socket.emit('joinedAsVoter', {
            state: getPublicRoomState(room),
            myChoice: room.voters[socket.id] ?? null
        });
        io.to(code).emit('pollUpdated', getPublicRoomState(room));
    });

    // Peserta mengirimkan atau mengubah pilihan suara
    socket.on('castVote', (optionIndex) => {
        const room = rooms[socket.data.roomCode];
        if (!room || socket.data.role !== 'VOTER') return;
        if (!room.isOpen) {
            socket.emit('errorMsg', 'Voting sudah dikunci oleh pembuat polling!');
            return;
        }
        if (typeof optionIndex !== 'number' || !room.options[optionIndex]) return;

        const prevChoice = room.voters[socket.id];
        if (prevChoice !== undefined && room.options[prevChoice]) {
            room.options[prevChoice].votes = Math.max(0, room.options[prevChoice].votes - 1);
        }

        room.voters[socket.id] = optionIndex;
        room.options[optionIndex].votes += 1;

        socket.emit('voteConfirmed', optionIndex);
        io.to(room.code).emit('pollUpdated', getPublicRoomState(room));
    });

    // Host mengganti ke pertanyaan berikutnya tanpa ganti kode room
    socket.on('nextQuestion', ({ question, options }) => {
        const room = rooms[socket.data.roomCode];
        if (!room || room.hostId !== socket.id) return;

        const cleanQuestion = (question || '').trim().slice(0, 160);
        const cleanOptions = (options || [])
            .map((opt) => (opt || '').trim().slice(0, 80))
            .filter((opt) => opt.length > 0)
            .slice(0, 4);

        if (!cleanQuestion || cleanOptions.length < 2) {
            socket.emit('errorMsg', 'Isi pertanyaan dan minimal 2 pilihan jawaban!');
            return;
        }

        room.question = cleanQuestion;
        room.options = cleanOptions.map((text) => ({ text, votes: 0 }));
        room.voters = {};
        room.isOpen = true;

        io.to(room.code).emit('questionChanged', getPublicRoomState(room));
    });

    // Host mengunci atau membuka kembali voting
    socket.on('toggleLock', () => {
        const room = rooms[socket.data.roomCode];
        if (!room || room.hostId !== socket.id) return;

        room.isOpen = !room.isOpen;
        io.to(room.code).emit('pollUpdated', getPublicRoomState(room));
    });

    // Host mereset hasil suara pertanyaan saat ini
    socket.on('resetVotes', () => {
        const room = rooms[socket.data.roomCode];
        if (!room || room.hostId !== socket.id) return;

        room.options.forEach((opt) => { opt.votes = 0; });
        room.voters = {};
        room.isOpen = true;

        io.to(room.code).emit('questionChanged', getPublicRoomState(room));
    });

    socket.on('disconnect', () => {
        const room = rooms[socket.data.roomCode];
        if (!room) return;

        if (socket.data.role === 'VOTER') {
            delete room.participants[socket.id];
            io.to(room.code).emit('pollUpdated', getPublicRoomState(room));
        } else if (room.hostId === socket.id) {
            io.to(room.code).emit('roomClosed', 'Pembuat polling telah menutup sesi ini.');
            delete rooms[room.code];
        }
    });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Live Polling Kelas berjalan di port ${PORT}`);
});
