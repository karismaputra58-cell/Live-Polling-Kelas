const socket = io();

const toast = document.getElementById('toast');
const homeSection = document.getElementById('homeSection');
const hostSection = document.getElementById('hostSection');
const voterSection = document.getElementById('voterSection');

const BAR_COLORS = ['#38bdf8', '#22c55e', '#facc15', '#f43f5e'];
const LABELS = ['A', 'B', 'C', 'D'];

let currentRole = null;
let mySelectedChoice = null;

function showToast(msg) {
    toast.textContent = msg ? `⚠️ ${msg}` : '';
}

function renderBars(container, state) {
    const total = state.totalVotes || 0;
    container.innerHTML = state.options.map((opt, idx) => {
        const pct = total > 0 ? Math.round((opt.votes / total) * 100) : 0;
        const color = BAR_COLORS[idx % BAR_COLORS.length];
        return `
            <div class="bar-item">
                <div class="bar-header">
                    <span><strong>${LABELS[idx]}.</strong> ${opt.text}</span>
                    <span>${opt.votes} suara (${pct}%)</span>
                </div>
                <div class="bar-track">
                    <div class="bar-fill" style="width:${pct}%; background:${color};"></div>
                </div>
            </div>
        `;
    }).join('');
}

function updateHostUI(state) {
    document.getElementById('hostRoomCode').textContent = state.code;
    document.getElementById('hostParticipantCount').textContent = state.participantCount;
    document.getElementById('hostTotalVotes').textContent = state.totalVotes;
    document.getElementById('hostQuestionText').textContent = state.question;

    const lockStatus = document.getElementById('hostLockStatus');
    const lockBtn = document.getElementById('toggleLockBtn');
    if (state.isOpen) {
        lockStatus.textContent = 'Status: Voting Dibuka';
        lockStatus.style.color = '#4ade80';
        lockBtn.textContent = 'Kunci Voting';
    } else {
        lockStatus.textContent = 'Status: Voting Dikunci';
        lockStatus.style.color = '#f87171';
        lockBtn.textContent = 'Buka Kembali Voting';
    }

    renderBars(document.getElementById('hostBarsContainer'), state);
}

function updateVoterUI(state) {
    document.getElementById('voterRoomCode').textContent = state.code;
    document.getElementById('voterTotalVotes').textContent = state.totalVotes;
    document.getElementById('voterQuestionText').textContent = state.question;

    const choicesEl = document.getElementById('voterChoicesContainer');
    choicesEl.innerHTML = state.options.map((opt, idx) => {
        const isSelected = mySelectedChoice === idx;
        return `
            <button class="choice-btn ${isSelected ? 'selected' : ''}" data-idx="${idx}" ${state.isOpen ? '' : 'disabled'}>
                <strong>${LABELS[idx]}.</strong> ${opt.text} ${isSelected ? '✅' : ''}
            </button>
        `;
    }).join('');

    choicesEl.querySelectorAll('.choice-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-idx'));
            socket.emit('castVote', idx);
        });
    });

    const noteEl = document.getElementById('voterStatusNote');
    noteEl.textContent = state.isOpen
        ? 'Pilih salah satu jawaban di atas. Kamu masih bisa mengganti pilihan selama voting belum dikunci.'
        : '🔒 Voting telah dikunci oleh Host.';

    renderBars(document.getElementById('voterBarsContainer'), state);
}

// Event Tombol Halaman Awal
document.getElementById('createBtn').addEventListener('click', () => {
    showToast('');
    const question = document.getElementById('questionInput').value;
    const options = Array.from(document.querySelectorAll('.opt-input')).map((el) => el.value);
    socket.emit('createPoll', { question, options });
});

document.getElementById('joinBtn').addEventListener('click', () => {
    showToast('');
    const nickname = document.getElementById('voterNameInput').value;
    const roomCode = document.getElementById('joinCodeInput').value;
    socket.emit('joinPoll', { roomCode, nickname });
});

// Event Kontrol Host
document.getElementById('toggleLockBtn').addEventListener('click', () => socket.emit('toggleLock'));
document.getElementById('resetVotesBtn').addEventListener('click', () => socket.emit('resetVotes'));

document.getElementById('nextQuestionBtn').addEventListener('click', () => {
    showToast('');
    const question = document.getElementById('nextQuestionInput').value;
    const options = Array.from(document.querySelectorAll('.next-opt-input')).map((el) => el.value);
    socket.emit('nextQuestion', { question, options });
});

// Listener Socket dari Server
socket.on('errorMsg', (msg) => showToast(msg));

socket.on('joinedAsHost', (state) => {
    currentRole = 'HOST';
    homeSection.classList.add('hidden');
    hostSection.classList.remove('hidden');
    updateHostUI(state);
});

socket.on('joinedAsVoter', ({ state, myChoice }) => {
    currentRole = 'VOTER';
    mySelectedChoice = myChoice;
    homeSection.classList.add('hidden');
    voterSection.classList.remove('hidden');
    updateVoterUI(state);
});

socket.on('voteConfirmed', (idx) => {
    mySelectedChoice = idx;
});

socket.on('pollUpdated', (state) => {
    if (currentRole === 'HOST') updateHostUI(state);
    if (currentRole === 'VOTER') updateVoterUI(state);
});

socket.on('questionChanged', (state) => {
    mySelectedChoice = null;
    if (currentRole === 'HOST') {
        document.getElementById('nextQuestionInput').value = '';
        document.querySelectorAll('.next-opt-input').forEach((el) => { el.value = ''; });
        updateHostUI(state);
    }
    if (currentRole === 'VOTER') updateVoterUI(state);
});

socket.on('roomClosed', (msg) => {
    alert(msg);
    window.location.reload();
});
