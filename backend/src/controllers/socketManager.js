const { Server } = require('socket.io');
const { preferences, translate } = require('./translation');

function connectToSocket(httpServer) {
    const io = new Server(httpServer, {
        cors: {origin:process.env.CLIENT_ORIGIN || 'http://localhost:5173', methods:['GET','POST']}
    });
    const messages = new Map();
    io.on('connection', socket => {
        socket.on('join-call', (path, username, settings) => {
            if (typeof path !== 'string' || !path.trim() || path.length > 2048 || socket.data.room) return;
            const room = 'meeting:' + path;
            socket.data.room = room;
            socket.data.username = typeof username === 'string' ? username.trim().slice(0,80) : '';
            socket.data.prefs = preferences(settings);
            socket.join(room);
            const participants = [...io.sockets.adapter.rooms.get(room)];
            io.to(room).emit('user-joined',socket.id,participants);
            for (const m of messages.get(room) || []) socket.emit('chat-message',m.text,m.sender,m.senderId);
        });
        socket.on('language-preferences', settings => {
            if (socket.data.room) socket.data.prefs = preferences(settings);
        });
        socket.on('signal',(toId,data) => {
            const room = socket.data.room;
            if (room && toId !== socket.id && io.sockets.adapter.rooms.get(room)?.has(toId))
                socket.to(toId).emit('signal',socket.id,data);
        });
        let lastCaption = 0;
        function publish(kind, raw) {
            const {room, username, prefs} = socket.data;
            if (!room || typeof raw !== 'string') return;
            const voice = kind === 'caption';
            const text = raw.trim().slice(0,voice ? 600 : 2000);
            if (!text || (voice && (!prefs.share || Date.now()-lastCaption < 250))) return;
            const sender = username || 'Guest';
            if (voice) lastCaption = Date.now();
            else {
                const history = messages.get(room) || [];
                history.push({text,sender,senderId:socket.id});
                if (history.length > 100) history.shift();
                messages.set(room,history);
            }
            const translations = new Map();
            for (const id of io.sockets.adapter.rooms.get(room) || []) {
                const peer = io.sockets.sockets.get(id);
                if (!peer) continue;
                const p = peer.data.prefs;
                if (voice && !p.cc) continue;
                const needs = id !== socket.id && (voice || (prefs.chat && p.chat)) && p.target !== prefs.source;
                if (needs && !translations.has(p.target)) {
                    translations.set(p.target,translate(text,prefs.source,p.target)
                        .catch(error => { console.warn('Translation unavailable',error.name,
                            /^Gemini HTTP \d+$/.test(error.message) ? error.message : ''); return null; }));
                }
                const result = needs ? translations.get(p.target) : Promise.resolve(text);
                const key = voice ? 'voiceQueue' : 'chatQueue';
                peer.data[key] = (peer.data[key] || Promise.resolve()).then(async () => {
                    const output = await result;
                    if (!peer.connected || peer.data.room !== room) return;
                    const current = peer.data.prefs;
                    if (voice && (!current.cc || current.target !== p.target)) return;
                    const show = voice || (current.chat && current.target === p.target);
                    peer.emit(kind,show ? output || text : text,sender,socket.id,
                        show && needs ? (output ? 'translated' : 'original') : '');
                }).catch(() => console.warn('Delivery failed'));
            }
        }
        socket.on('chat-message',text => publish('chat-message',text));
        socket.on('caption',text => publish('caption',text));
        socket.on('disconnect',() => {
            const room = socket.data.room;
            if (!room) return;
            if (io.sockets.adapter.rooms.has(room)) io.to(room).emit('user-left',socket.id);
            else messages.delete(room);
        });
    });
    return io;
}
module.exports = {connectToSocket};
