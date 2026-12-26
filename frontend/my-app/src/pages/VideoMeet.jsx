import { MeetingLanguages, SpeechInput } from "../components/MeetingLanguages";
import { useEffect, useRef, useState } from 'react';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { useLocation } from 'react-router-dom';
import { io } from 'socket.io-client';
import './VideoMeet.css';

const serverUrl = import.meta.env.VITE_SERVER_URL ||
    `${window.location.protocol}//${window.location.hostname}:3000`;
const peerConfig = {
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};
const { VITE_TURN_URL, VITE_TURN_USERNAME, VITE_TURN_CREDENTIAL } = import.meta.env;
if (VITE_TURN_URL && VITE_TURN_USERNAME && VITE_TURN_CREDENTIAL) {
    peerConfig.iceServers.push({
        urls: VITE_TURN_URL,
        username: VITE_TURN_USERNAME,
        credential: VITE_TURN_CREDENTIAL
    });
}
const mediaKinds = ['audio', 'video'];

function MeetingVideo({ stream, muted = false, connectionState }) {
    const ref = useRef(null);
    const [blockedStream, setBlockedStream] = useState(null);

    useEffect(() => {
        const video = ref.current;
        video.srcObject = stream;
        if (stream) {
            video.play().catch((error) => {
                if (video.srcObject === stream && error.name === 'NotAllowedError') {
                    setBlockedStream(stream);
                }
            });
        }
        return () => { video.srcObject = null; };
    }, [stream]);

    const failed = connectionState === 'failed';
    const disconnected = connectionState === 'disconnected';
    const message = failed ? 'Could not connect to this participant.'
        : disconnected ? 'Participant connection interrupted.'
        : !muted && !stream ? 'Waiting for participant media…' : '';
    const audioOnly = stream && stream.getVideoTracks().length === 0;

    return (
        <div className="meeting-video-tile">
            <video ref={ref} autoPlay muted={muted} playsInline
                controls={Boolean(stream) && !muted && !failed && !disconnected}
                onPlaying={() => setBlockedStream(null)} />
            {message && <p className="meeting-video-overlay" role="status">{message}</p>}
            {!message && audioOnly && blockedStream !== stream && (
                <p className="meeting-video-overlay meeting-video-label">Camera unavailable</p>
            )}
            {!message && stream && blockedStream === stream && (
                <div className="meeting-video-overlay">
                    <Button variant="contained" onClick={() => ref.current.play().catch(console.error)}>
                        Play participant media
                    </Button>
                </div>
            )}
        </div>
    );
}

function closePeers(session) {
    for (const { connection } of session.peers.values()) connection.close();
    session.peers.clear();
}

export default function VideoMeet() {
    const { pathname } = useLocation();
    return <Meeting key={pathname} room={pathname} />;
}

function Meeting({ room }) {
    const sessionRef = useRef(null);
    const prefRef = useRef({ source:'en', target:'en', cc:false, share:false, chat:false });
    const [prefs,setPrefs] = useState(prefRef.current);
    const [caption,setCaption] = useState(null);
    useEffect(() => {
        if (!caption) return;
        const timer = setTimeout(() => setCaption(null),8000);
        return () => clearTimeout(timer);
    },[caption]);
    function change(key,value) {
        const next = {...prefRef.current,[key]:value};
        prefRef.current = next;
        setPrefs(next);
        if (key === 'cc' || key === 'target') setCaption(null);
        const socket = sessionRef.current?.socket;
        if (socket?.connected) socket.emit('language-preferences',next);
    }
    const [username, setUsername] = useState('');
    const [status, setStatus] = useState('idle');
    const [notice, setNotice] = useState('');
    const [localStream, setLocalStream] = useState(null);
    const [participants, setParticipants] = useState([]);
    const [remoteStreams, setRemoteStreams] = useState({});
    const [peerStates, setPeerStates] = useState({});
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState('');
    const [mediaEnabled, setMediaEnabled] = useState({ audio: true, video: true });

    function disposeSession() {
        const session = sessionRef.current;
        if (!session) return;

        sessionRef.current = null;
        session.socket?.removeAllListeners();
        session.socket?.disconnect();
        closePeers(session);
        session.stream?.getTracks().forEach((track) => track.stop());
    }

    useEffect(() => disposeSession, []);

    async function join(event) {
        event.preventDefault();
        const name = username.trim();
        if (!name || sessionRef.current) return;

        const session = { peers: new Map(), stream: null, socket: null, participants: new Set() };
        sessionRef.current = session;
        setStatus('joining');
        setNotice('');

        const deviceStreams = await Promise.allSettled(mediaKinds.map(async (kind) => (
            navigator.mediaDevices.getUserMedia({ [kind]: true })
        )));
        const tracks = deviceStreams.flatMap((result) => (
            result.status === 'fulfilled' ? result.value.getTracks() : []
        ));
        if (sessionRef.current !== session) {
            tracks.forEach((track) => track.stop());
            return;
        }

        session.stream = tracks.length ? new MediaStream(tracks) : null;
        setLocalStream(session.stream);
        setMediaEnabled({
            audio: tracks.some((track) => track.kind === 'audio'),
            video: tracks.some((track) => track.kind === 'video')
        });
        if (tracks.length < mediaKinds.length) {
            const missing = mediaKinds.filter((kind) => !tracks.some((track) => track.kind === kind));
            const devices = missing.map((kind) => kind === 'video' ? 'camera' : 'microphone');
            setNotice(`Could not access: ${devices.join(' and ')}. Check browser permissions and whether another app is using the device.`);
        }

        const socket = io(serverUrl, { autoConnect: false });
        session.socket = socket;

        function getPeer(id) {
            const existing = session.peers.get(id);
            if (existing) return existing;

            const connection = new RTCPeerConnection(peerConfig);
            const stream = new MediaStream();
            const peer = { connection, candidates: [], pending: Promise.resolve() };
            session.peers.set(id, peer);
            connection.onicecandidate = ({ candidate }) => {
                if (candidate && socket.connected && session.peers.get(id) === peer) {
                    socket.emit('signal', id, { ice: candidate.toJSON() });
                }
            };
            connection.onconnectionstatechange = () => {
                if (session.peers.get(id) !== peer) return;
                setPeerStates((current) => ({ ...current, [id]: connection.connectionState }));
            };
            connection.ontrack = ({ track }) => {
                if (session.peers.get(id) !== peer) return;
                stream.addTrack(track);
                setRemoteStreams((current) => ({ ...current, [id]: stream }));
            };
            return peer;
        }

        function queuePeerTask(id, task) {
            const peer = getPeer(id);
            peer.pending = peer.pending.then(() => {
                if (session.peers.get(id) === peer) return task(peer);
            }).catch((error) => {
                if (session.peers.get(id) === peer) {
                    console.error('Meeting signaling failed', error);
                    setPeerStates((current) => ({ ...current, [id]: 'failed' }));
                }
            });
        }

        async function addCandidate(connection, candidate) {
            try {
                await connection.addIceCandidate(candidate);
            } catch (error) {
                console.warn('Could not add meeting ICE candidate', error);
            }
        }

        function sendDescription(id, connection) {
            if (socket.connected && session.peers.get(id)?.connection === connection) {
                socket.emit('signal', id, { sdp: connection.localDescription.toJSON() });
            }
        }

        socket.on('connect', () => {
            setMessages([]);
            socket.emit('join-call', room, name, prefRef.current);
        });
        socket.on('connect_error', () => {
            setStatus('reconnecting');
        });
        socket.on('disconnect', () => {
            setCaption(null);
            closePeers(session);
            session.participants.clear();
            setRemoteStreams({});
            setPeerStates({});
            setParticipants([]);
            setStatus('reconnecting');
        });
        socket.on('user-joined', (joinedId, ids) => {
            const remoteIds = ids.filter((id) => id !== socket.id);
            session.participants = new Set(remoteIds);
            setParticipants(remoteIds);

            if (joinedId !== socket.id) return;
            setStatus('connected');
            if (typeof RTCPeerConnection === 'undefined') return;
            for (const id of remoteIds) {
                queuePeerTask(id, async ({ connection }) => {
                    for (const kind of mediaKinds) {
                        const track = tracks.find((item) => item.kind === kind);
                        connection.addTransceiver(track ?? kind, track
                            ? { direction: 'sendrecv', streams: [session.stream] }
                            : { direction: 'recvonly' });
                    }
                    await connection.setLocalDescription(await connection.createOffer());
                    sendDescription(id, connection);
                });
            }
        });
        socket.on('user-left', (id) => {
            session.participants.delete(id);
            session.peers.get(id)?.connection.close();
            session.peers.delete(id);
            setParticipants((current) => current.filter((participant) => participant !== id));
            setPeerStates((current) => {
                const next = { ...current };
                delete next[id];
                return next;
            });
            setRemoteStreams((current) => {
                const next = { ...current };
                delete next[id];
                return next;
            });
        });
        socket.on('signal', (id, payload) => {
            if (!session.participants.has(id) || typeof RTCPeerConnection === 'undefined') return;

            let signal;
            try {
                signal = typeof payload === 'string' ? JSON.parse(payload) : payload;
            } catch {
                return;
            }
            if (!signal || typeof signal !== 'object') return;

            queuePeerTask(id, async ({ connection, candidates }) => {
                if (signal.sdp) {
                    await connection.setRemoteDescription(signal.sdp);
                    if (signal.sdp.type === 'offer') {
                        for (const transceiver of connection.getTransceivers()) {
                            const track = tracks.find((item) => item.kind === transceiver.receiver.track.kind);
                            if (track) {
                                await transceiver.sender.replaceTrack(track);
                                transceiver.sender.setStreams(session.stream);
                            }
                            transceiver.direction = track ? 'sendrecv' : 'recvonly';
                        }
                        await connection.setLocalDescription(await connection.createAnswer());
                        sendDescription(id, connection);
                    }
                    for (const candidate of candidates.splice(0)) {
                        await addCandidate(connection, candidate);
                    }
                } else if (signal.ice) {
                    if (connection.remoteDescription) {
                        await addCandidate(connection, signal.ice);
                    } else {
                        candidates.push(signal.ice);
                    }
                }
            });
        });
        socket.on('caption', (text,sender,senderId,tag) => {
            if (prefRef.current.cc) setCaption({text,sender:senderId === socket.id ? 'You' : sender,tag});
        });
        socket.on('chat-message', (text, sender, senderId, tag) => {
            setMessages((current) => [
                ...current, { text, sender, tag, own: senderId === socket.id }
            ].slice(-100));
        });

        socket.connect();
    }

    function leave() {
        disposeSession();
        setCaption(null);
        change('share',false);
        change('chat',false);
        setStatus('idle');
        setNotice('');
        setLocalStream(null);
        setRemoteStreams({});
        setPeerStates({});
        setParticipants([]);
        setMessages([]);
        setDraft('');
    }

    function toggleMedia(kind) {
        const track = localStream?.getTracks().find((item) => item.kind === kind);
        if (!track) return;

        track.enabled = !track.enabled;
        setMediaEnabled((current) => ({ ...current, [kind]: track.enabled }));
    }

    function sendMessage(event) {
        event.preventDefault();
        const socket = sessionRef.current?.socket;
        const text = draft.trim();
        if (status !== 'connected' || !socket?.connected || !text) return;

        socket.emit('chat-message', text);
        setDraft('');
    }

    return (
        <main className="meeting">
            <h1>Video meeting</h1>
            <MeetingLanguages prefs={prefs} change={change} />
            {status === 'connected' && prefs.share && (mediaEnabled.audio
                ? <SpeechInput key={prefs.source} sessionRef={sessionRef} stream={localStream} source={prefs.source} />
                : <small>Transcription paused. Microphone muted or unavailable.</small>)}
            {prefs.cc && caption && <div role="status" style={{background:'#101929',color:'white',padding:14,
                borderRadius:12,fontSize:'1.2rem',overflowWrap:'anywhere'}}>
                <strong>{caption.sender}</strong> <bdi dir="auto">{caption.text}</bdi>
                {caption.tag === 'original' && <small> (translation unavailable)</small>}
            </div>}
            {status === 'idle' ? (
                <form className="meeting-form" onSubmit={join}>
                    <TextField label="Username" value={username} required
                        onChange={(event) => setUsername(event.target.value)}
                        slotProps={{ htmlInput: { maxLength: 80 } }} />
                    <Button type="submit" variant="contained" disabled={!username.trim()}>Connect</Button>
                </form>
            ) : (
                <>
                    <div className="meeting-controls">
                        <Button onClick={() => toggleMedia('audio')} disabled={!localStream?.getAudioTracks().length}>
                            {mediaEnabled.audio ? 'Mute microphone' : 'Unmute microphone'}
                        </Button>
                        <Button onClick={() => toggleMedia('video')} disabled={!localStream?.getVideoTracks().length}>
                            {mediaEnabled.video ? 'Turn camera off' : 'Turn camera on'}
                        </Button>
                        <Button onClick={leave} color="error" variant="outlined">Leave</Button>
                    </div>
                    <div role="status">
                        {status === 'joining' && 'Joining meeting…'}
                        {status === 'reconnecting' && 'Connecting to the meeting server…'}
                        {status === 'connected' && !participants.length && 'Waiting for another participant…'}
                        {notice && <p>{notice}</p>}
                    </div>
                    <div className="meeting-content">
                        <section className="meeting-videos" aria-label="Participants">
                            <figure>
                                <MeetingVideo stream={localStream} muted />
                                <figcaption>You</figcaption>
                            </figure>
                            {participants.map((id) => (
                                <figure key={id}>
                                    <MeetingVideo stream={remoteStreams[id] ?? null} connectionState={peerStates[id]} />
                                    <figcaption>Socket ID: {id}</figcaption>
                                </figure>
                            ))}
                        </section>
                        <section className="meeting-chat" aria-label="Meeting chat">
                            <h2>Chat</h2>
                            <ol role="log" aria-label="Messages">
                                {messages.map(({ sender, text, own, tag }, index) => (
                                    <li key={index}><strong>{own ? 'You' : sender}</strong> <bdi dir="auto">{text}</bdi>
                                        {tag && <small> ({tag === 'original' ? 'translation unavailable' : tag})</small>}</li>
                                ))}
                            </ol>
                            <form className="meeting-form" onSubmit={sendMessage}>
                                <TextField label="Message" value={draft} size="small" fullWidth
                                    onChange={(event) => setDraft(event.target.value)}
                                    slotProps={{ htmlInput: { maxLength: 2000 } }} />
                                <Button type="submit" variant="contained"
                                    disabled={status !== 'connected' || !draft.trim()}>Send</Button>
                            </form>
                        </section>
                    </div>
                </>
            )}
        </main>
    );
}
