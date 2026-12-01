import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ArrowForwardRounded from '@mui/icons-material/ArrowForwardRounded';
import ArrowOutwardRounded from '@mui/icons-material/ArrowOutwardRounded';
import GridViewRounded from '@mui/icons-material/GridViewRounded';
import LinkRounded from '@mui/icons-material/LinkRounded';
import MicRounded from '@mui/icons-material/MicRounded';
import ChatBubbleOutlineRounded from '@mui/icons-material/ChatBubbleOutlineRounded';
import VideocamRounded from '@mui/icons-material/VideocamRounded';
import './Dashboard.css';

function getMeetingCode(value) {
    const input = value.trim();
    let code = input;

    if (input.includes('://')) {
        try {
            const url = new URL(input);
            if (url.origin !== window.location.origin) return '';
            code = url.pathname.slice(1);
        } catch {
            return '';
        }
    }

    return /^[a-z0-9_-]+$/i.test(code) && !['auth', 'dashboard'].includes(code.toLowerCase())
        ? code
        : '';
}

export default function Dashboard() {
    const navigate = useNavigate();
    const [invite, setInvite] = useState('');
    const [error, setError] = useState('');

    function startMeeting() {
        const bytes = window.crypto.getRandomValues(new Uint8Array(8));
        const code = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
        navigate(`/room-${code}`);
    }

    function joinMeeting(event) {
        event.preventDefault();
        const code = getMeetingCode(invite);
        if (!code) {
            setError('Enter a meeting code or a LinguaMeet invite link from this site.');
            return;
        }
        navigate(`/${code}`);
    }

    return (
        <div className="dashboard">
            <aside className="dashboard-sidebar">
                <Link to="/" className="dashboard-brand">
                    <span className="dashboard-brand-icon"><VideocamRounded /></span>
                    <span>LinguaMeet<span className="dashboard-brand-ai"> AI</span></span>
                </Link>
                <nav aria-label="Workspace">
                    <Link to="/dashboard" className="dashboard-nav-current" aria-current="page">
                        <GridViewRounded /> Dashboard
                    </Link>
                </nav>
            </aside>

            <main className="dashboard-main">
                <header className="dashboard-topbar">
                    <span>Meeting workspace</span>
                    <Link to="/">Home <ArrowOutwardRounded /></Link>
                </header>

                <div className="dashboard-body">
                    <section className="dashboard-hero" aria-labelledby="dashboard-title">
                        <div className="dashboard-hero-copy">
                            <h1 id="dashboard-title">Meet from anywhere.</h1>
                            <p>Start a video call or use an invite to join someone else.</p>
                            <button className="dashboard-button dashboard-button-light" onClick={startMeeting}>
                                <VideocamRounded /> New meeting <ArrowForwardRounded />
                            </button>
                        </div>
                        <div className="dashboard-illustration" aria-hidden="true">
                            <div className="dashboard-illustration-orbit" />
                            <span className="dashboard-illustration-chat"><ChatBubbleOutlineRounded /></span>
                            <span className="dashboard-illustration-camera"><VideocamRounded /></span>
                            <span className="dashboard-illustration-mic"><MicRounded /></span>
                        </div>
                    </section>

                    <section className="dashboard-join" aria-labelledby="dashboard-join-title">
                        <span className="dashboard-join-icon"><LinkRounded /></span>
                        <div>
                            <h2 id="dashboard-join-title">Join a meeting</h2>
                            <p>Use the code or link shared by your host.</p>
                        </div>
                        <form onSubmit={joinMeeting}>
                            <div className="dashboard-join-field">
                                <label htmlFor="dashboard-invite">Meeting code or invite link</label>
                                <input id="dashboard-invite" value={invite} placeholder="Enter a code or paste a link"
                                    autoComplete="off" autoCapitalize="none" spellCheck={false}
                                    aria-invalid={Boolean(error)} aria-describedby={error ? 'dashboard-invite-error' : undefined}
                                    onChange={(event) => { setInvite(event.target.value); setError(''); }} />
                                {error && <p id="dashboard-invite-error" role="alert">{error}</p>}
                            </div>
                            <button className="dashboard-button dashboard-button-primary" type="submit" disabled={!invite.trim()}>
                                Join <ArrowForwardRounded />
                            </button>
                        </form>
                    </section>

                    <section className="dashboard-guide" aria-labelledby="dashboard-guide-title">
                        <h2 id="dashboard-guide-title">Before you join</h2>
                        <div className="dashboard-guide-grid">
                            <article>
                                <span className="dashboard-guide-icon"><MicRounded /></span>
                                <h3>Allow camera and microphone</h3>
                                <p>Grant browser permissions so people can see and hear you. You can turn either off during the call.</p>
                            </article>
                            <article>
                                <span className="dashboard-guide-icon"><LinkRounded /></span>
                                <h3>Share your room link</h3>
                                <p>Starting a meeting? Copy the room URL from your address bar and send it to the people you want to invite.</p>
                            </article>
                        </div>
                    </section>
                </div>
            </main>
        </div>
    );
}
