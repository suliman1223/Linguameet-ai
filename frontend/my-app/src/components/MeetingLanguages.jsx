import { useEffect, useState } from 'react';

const languages = {
    ur:['Urdu · اردو','ur-PK'], de:['German · Deutsch','de-DE'],
    en:['English','en-US'], ar:['Arabic · العربية','ar-SA'],
    fr:['French · Français','fr-FR'], es:['Spanish · Español','es-ES'],
    hi:['Hindi · हिन्दी','hi-IN'], tr:['Turkish · Türkçe','tr-TR']
};

export function MeetingLanguages({ prefs, change }) {
    return <fieldset style={{border:'1px solid #8494ab',borderRadius:12,padding:14,minWidth:0}}>
        <legend>Languages</legend>
        <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:16}}>
            {Object.entries({source:'I speak and type',target:'Show captions and chat in'}).map(([key,label]) =>
                <label key={key}>{label}{' '}
                    <select style={{padding:8,borderRadius:6}} value={prefs[key]}
                        onChange={e => change(key,e.target.value)}>
                        {Object.entries(languages).map(([id,[name]]) =>
                            <option key={id} value={id}>{name}</option>)}
                    </select>
                </label>)}
            {Object.entries({cc:'Show captions',share:'Transcribe my microphone',chat:'Translate my incoming and outgoing chat'}).map(([key,label]) =>
                <label key={key}><input type="checkbox" checked={prefs[key]}
                    onChange={e => change(key,e.target.checked)} /> {label}</label>)}
        </div>
        <small>Demo only. Use fictional text. Your browser may send speech to its provider.
            Shared transcripts go to the meeting. Translation sends text to Google.
            Both people must enable chat translation.</small>
    </fieldset>;
}

export function SpeechInput({ sessionRef, stream, source }) {
    const [status,setStatus] = useState('Starting speech recognition…');
    useEffect(() => {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const track = stream?.getAudioTracks()[0];
        if (!Recognition || !track) return;
        let stopped = false, timer;
        const rec = new Recognition();
        rec.lang = languages[source][1];
        rec.continuous = true;
        rec.interimResults = false;
        function active() {
            return !stopped && track.enabled && track.readyState === 'live' &&
                sessionRef.current?.stream === stream && sessionRef.current.socket?.connected;
        }
        function start() {
            if (!active()) return;
            try { rec.start(track); }
            catch { stopped = true; setStatus('Cannot start captions. Check microphone access.'); }
        }
        rec.onstart = () => setStatus('Transcribing your microphone');
        rec.onresult = event => {
            if (!active()) return;
            const lines = [];
            for (let i = event.resultIndex; i < event.results.length; i++) {
                if (event.results[i].isFinal) lines.push(event.results[i][0].transcript);
            }
            if (lines.length) sessionRef.current.socket.emit('caption',lines.join(' '));
        };
        rec.onerror = event => {
            if (stopped || event.error === 'no-speech') return;
            stopped = true;
            setStatus('Speech stopped (' + event.error + '). Toggle transcription to retry.');
        };
        rec.onend = () => { if (active()) timer = setTimeout(start,500); };
        function stop() {
            stopped = true;
            clearTimeout(timer);
            rec.onend = rec.onresult = rec.onstart = rec.onerror = null;
            try { rec.abort(); } catch { /* already closed */ }
        }
        track.addEventListener('ended',stop);
        start();
        return () => { track.removeEventListener('ended',stop); stop(); };
    },[sessionRef,stream,source]);
    return <small role="status">{!(window.SpeechRecognition || window.webkitSpeechRecognition)
        ? 'Speech unavailable in this browser. Try desktop Chrome.' : status}</small>;
}
