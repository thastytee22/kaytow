
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function Dashboard() {
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const [accessError, setAccessError] = useState('')

    const navigate = useNavigate()

    useEffect(() => {
        let active = true

        async function loadUser() {
            try {
                const { data: { user }, error } = await supabase.auth.getUser()

                if (error || !user) {
                    navigate('/login', { replace: true })
                    return
                }

                const { data: profile, error: profileError } = await supabase
                    .from('profiles')
                    .select('display_name, gender, interested_in, connection_intentions, country, city')
                    .eq('id', user.id)
                    .maybeSingle()

                if (profileError) {
                    if (active) {
                        setAccessError(
                            'We could not verify your profile. Please refresh the page and try again.'
                        )
                        setLoading(false)
                    }
                    return
                }

                const profileComplete =
                    profile &&
                    profile.display_name?.trim() &&
                    profile.gender &&
                    profile.interested_in &&
                    Array.isArray(profile.connection_intentions) &&
                    profile.connection_intentions.length > 0 &&
                    profile.country?.trim() &&
                    profile.city?.trim()

                if (!profileComplete) {
                    navigate('/profile-setup', { replace: true })
                    return
                }

                if (active) {
                    setUser(user)
                    setLoading(false)
                }
            } catch {
                if (active) {
                    setAccessError(
                        'Something went wrong while checking your account. Please refresh and try again.'
                    )
                    setLoading(false)
                }
            }
        }

        loadUser()

        return () => {
            active = false
        }
    }, [navigate])

    const initial = user?.email?.charAt(0).toUpperCase() || 'K'

    return (
        <>
            <style>{`
                :root {
                    --velora-dashboard-bg: #F5F0E8;
                    --velora-dashboard-card: #fffdf9;
                    --velora-dashboard-text: #252323;
                    --velora-dashboard-muted: #756d65;
                    --velora-dashboard-soft-muted: #817970;
                    --velora-dashboard-border: #e8dfd3;
                    --velora-dashboard-card-border: #e9dfd2;
                    --velora-dashboard-accent: #793D4D;
                    --velora-dashboard-hover: #eee5d9;
                    --velora-dashboard-note: #eee5d9;
                    --velora-dashboard-verified-bg: #edf4ec;
                    --velora-dashboard-verified-text: #52785e;
                }

                html[data-theme="dark"] {
                    --velora-dashboard-bg: #181617;
                    --velora-dashboard-card: #292326;
                    --velora-dashboard-text: #F3ECE8;
                    --velora-dashboard-muted: #BDB2B0;
                    --velora-dashboard-soft-muted: #A99D9B;
                    --velora-dashboard-border: #403538;
                    --velora-dashboard-card-border: #403538;
                    --velora-dashboard-accent: #D49AA8;
                    --velora-dashboard-hover: #393033;
                    --velora-dashboard-note: #292326;
                    --velora-dashboard-verified-bg: #29372E;
                    --velora-dashboard-verified-text: #A8D0B0;
                }

                .velora-dashboard-loading {
                    min-height: 100vh;
                    display: grid;
                    place-items: center;
                    padding: 25px;
                    background: var(--velora-dashboard-bg);
                    color: var(--velora-dashboard-accent);
                    font-family: Arial, sans-serif;
                }

                .dashboard-error-content {
                    text-align: center;
                    max-width: 500px;
                }

                .dashboard-error-content p {
                    color: var(--velora-dashboard-text);
                    line-height: 1.7;
                }

                .dashboard-retry {
                    margin-top: 20px;
                    padding: 12px 22px;
                    background: var(--velora-dashboard-accent);
                    color: #fff;
                    border: none;
                    border-radius: 4px;
                    cursor: pointer;
                }

                .velora-dashboard {
                    min-height: 100vh;
                    background: var(--velora-dashboard-bg);
                    color: var(--velora-dashboard-text);
                    font-family: Arial, sans-serif;
                }

                .velora-dashboard * {
                    box-sizing: border-box;
                }

                .dashboard-main {
                    max-width: 1200px;
                    margin: auto;
                    padding: 75px 35px 100px;
                }

                .dashboard-welcome {
                    margin-bottom: 48px;
                }

                .dashboard-label {
                    color: var(--velora-dashboard-accent);
                    letter-spacing: 3px;
                    font-size: 11px;
                    font-weight: bold;
                    margin-bottom: 18px;
                }

                .dashboard-welcome h1 {
                    font-family: Georgia, serif;
                    font-size: clamp(38px, 5vw, 58px);
                    font-weight: normal;
                    line-height: 1.15;
                    max-width: 650px;
                    margin-bottom: 17px;
                }

                .dashboard-welcome p {
                    color: var(--velora-dashboard-muted);
                    font-size: 15px;
                    line-height: 1.8;
                }

                .dashboard-section-heading {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 20px;
                }

                .dashboard-section-heading h2 {
                    font-family: Georgia, serif;
                    font-size: 26px;
                    font-weight: normal;
                }

                .dashboard-profile-card {
                    background: var(--velora-dashboard-card);
                    border: 1px solid var(--velora-dashboard-card-border);
                    padding: 30px;
                    border-radius: 8px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 20px;
                    margin-bottom: 55px;
                }

                .dashboard-profile-info {
                    display: flex;
                    align-items: center;
                    gap: 18px;
                    min-width: 0;
                }

                .dashboard-profile-avatar {
                    width: 62px;
                    height: 62px;
                    flex-shrink: 0;
                    border-radius: 50%;
                    background: var(--velora-dashboard-accent);
                    color: white;
                    display: grid;
                    place-items: center;
                    font-family: Georgia, serif;
                    font-size: 25px;
                }

                .dashboard-profile-info h3 {
                    font-family: Georgia, serif;
                    font-size: 19px;
                    font-weight: normal;
                    margin-bottom: 7px;
                }

                .dashboard-profile-info p {
                    color: var(--velora-dashboard-soft-muted);
                    font-size: 13px;
                    overflow-wrap: anywhere;
                }

                .dashboard-verified {
                    color: var(--velora-dashboard-verified-text);
                    background: var(--velora-dashboard-verified-bg);
                    border-radius: 30px;
                    padding: 9px 15px;
                    font-size: 12px;
                    white-space: nowrap;
                }

                .dashboard-discovery-panel {
                    background: var(--velora-dashboard-card);
                    border: 1px solid var(--velora-dashboard-card-border);
                    border-radius: 8px;
                    padding: 40px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 30px;
                    margin-bottom: 45px;
                }

                .dashboard-discovery-panel h3 {
                    font-family: Georgia, serif;
                    font-size: 29px;
                    font-weight: normal;
                    margin-bottom: 12px;
                }

                .dashboard-discovery-panel p {
                    max-width: 550px;
                    color: var(--velora-dashboard-muted);
                    font-size: 14px;
                    line-height: 1.8;
                }

                .dashboard-discovery-button {
                    display: inline-block;
                    flex-shrink: 0;
                    background: var(--velora-dashboard-accent);
                    color: #fff;
                    padding: 15px 27px;
                    border-radius: 4px;
                    text-decoration: none;
                    font-size: 13px;
                    transition: 0.2s;
                }

                .dashboard-discovery-button:hover {
                    opacity: 0.88;
                    transform: translateY(-2px);
                }

                .dashboard-discovery-grid {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 20px;
                }

                .dashboard-discovery-card {
                    background: var(--velora-dashboard-card);
                    border: 1px solid var(--velora-dashboard-card-border);
                    border-radius: 8px;
                    padding: 30px 25px;
                    min-height: 210px;
                }

                .dashboard-card-icon {
                    color: var(--velora-dashboard-accent);
                    font-family: Georgia, serif;
                    font-size: 29px;
                    margin-bottom: 20px;
                }

                .dashboard-discovery-card h3 {
                    font-family: Georgia, serif;
                    font-size: 21px;
                    font-weight: normal;
                    margin-bottom: 12px;
                }

                .dashboard-discovery-card p {
                    font-size: 13px;
                    color: var(--velora-dashboard-soft-muted);
                    line-height: 1.8;
                }

                .dashboard-bottom-note {
                    margin-top: 55px;
                    padding: 35px;
                    text-align: center;
                    background: var(--velora-dashboard-note);
                    border-radius: 8px;
                }

                .dashboard-bottom-note h2 {
                    font-family: Georgia, serif;
                    font-size: 28px;
                    font-weight: normal;
                    margin-bottom: 12px;
                }

                .dashboard-bottom-note p {
                    color: var(--velora-dashboard-muted);
                    font-size: 14px;
                    line-height: 1.7;
                }

                .dashboard-footer {
                    border-top: 1px solid var(--velora-dashboard-border);
                    padding: 25px 7%;
                    display: flex;
                    justify-content: space-between;
                    gap: 15px;
                    color: var(--velora-dashboard-soft-muted);
                    font-size: 12px;
                }

                @media (max-width: 750px) {
                    .dashboard-main {
                        padding: 55px 22px 70px;
                    }

                    .dashboard-profile-card {
                        align-items: flex-start;
                        flex-direction: column;
                    }

                    .dashboard-discovery-panel {
                        align-items: flex-start;
                        flex-direction: column;
                        padding: 28px;
                    }

                    .dashboard-discovery-grid {
                        grid-template-columns: 1fr;
                    }

                    .dashboard-discovery-card {
                        min-height: auto;
                    }

                    .dashboard-footer {
                        padding: 22px;
                        flex-direction: column;
                        text-align: center;
                    }
                }

                @media (max-width: 420px) {
                    .dashboard-profile-card {
                        padding: 22px;
                    }

                    .dashboard-discovery-panel {
                        padding: 23px;
                    }

                    .dashboard-discovery-panel h3 {
                        font-size: 25px;
                    }

                    .dashboard-bottom-note {
                        padding: 27px 20px;
                    }
                }
            `}</style>

            {loading && (
                <main className="velora-dashboard-loading">
                    Checking your KAYTOW account...
                </main>
            )}

            {!loading && accessError && (
                <main className="velora-dashboard-loading">
                    <div className="dashboard-error-content">
                        <p>{accessError}</p>

                        <button
                            type="button"
                            className="dashboard-retry"
                            onClick={() => window.location.reload()}
                        >
                            Try again
                        </button>
                    </div>
                </main>
            )}

            {!loading && !accessError && user && (
                <main className="velora-dashboard">

                    {/* MAIN CONTENT */}
                    <section className="dashboard-main">

                        <div className="dashboard-welcome">
                            <div className="dashboard-label">
                                WELCOME TO KAYTOW
                            </div>

                            <h1>
                                Your next connection
                                starts here.
                            </h1>

                            <p>
                                A new chapter begins with a single connection.
                                Take your time, explore possibilities and discover
                                people from around the world.
                            </p>
                        </div>

                        {/* ACCOUNT */}
                        <div className="dashboard-section-heading">
                            <h2>Your account</h2>
                        </div>

                        <div className="dashboard-profile-card">
                            <div className="dashboard-profile-info">
                                <div className="dashboard-profile-avatar">
                                    {initial}
                                </div>

                                <div>
                                    <h3>Welcome back</h3>
                                    <p>{user.email}</p>
                                </div>
                            </div>

                            <div className="dashboard-verified">
                                ✓ Email verified
                            </div>
                        </div>

                        {/* DISCOVERY */}
                        <div className="dashboard-section-heading">
                            <h2>Discover</h2>
                        </div>

                        <div className="dashboard-discovery-panel">
                            <div>
                                <h3>Someone new could be waiting.</h3>

                                <p>
                                    Explore profiles, meet people nearby or
                                    across the world, and discover connections
                                    that match your preferences.
                                </p>
                            </div>

                            <Link
                                to="/discovery"
                                className="dashboard-discovery-button"
                            >
                                Discover people →
                            </Link>
                        </div>

                        {/* CONNECTION INTENTIONS */}
                        <div className="dashboard-section-heading">
                            <h2>Connections for every intention</h2>
                        </div>

                        <div className="dashboard-discovery-grid">

                            <article className="dashboard-discovery-card">
                                <div className="dashboard-card-icon">♡</div>

                                <h3>Love</h3>

                                <p>
                                    Discover meaningful connections
                                    and possibilities for something beautiful.
                                </p>
                            </article>

                            <article className="dashboard-discovery-card">
                                <div className="dashboard-card-icon">✧</div>

                                <h3>Dating</h3>

                                <p>
                                    Meet interesting people and see
                                    where a new connection could lead.
                                </p>
                            </article>

                            <article className="dashboard-discovery-card">
                                <div className="dashboard-card-icon">∞</div>

                                <h3>Friendship</h3>

                                <p>
                                    Find new friends, share interests
                                    and create meaningful memories.
                                </p>
                            </article>

                        </div>

                        {/* BOTTOM NOTE */}
                        <div className="dashboard-bottom-note">
                            <h2>Something beautiful is beginning.</h2>

                            <p>
                                Take your time, be yourself and stay open
                                to the possibilities of meeting someone new.
                            </p>
                        </div>

                    </section>

                    {/* FOOTER */}
                    <footer className="dashboard-footer">
                        <span>
                            © {new Date().getFullYear()} KAYTOW. All rights reserved.
                        </span>
                        <span>Where connections begin.</span>
                    </footer>

                </main>
            )}
        </>
    )
}

export default Dashboard
