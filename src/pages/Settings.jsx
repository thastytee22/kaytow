
import { Link, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'

function Settings() {
    const [theme, setTheme] = useState(() => {
        try {
            return localStorage.getItem('velora-theme') || 'light'
        } catch {
            return 'light'
        }
    })

    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const [accountError, setAccountError] = useState('')
    const [loggingOut, setLoggingOut] = useState(false)
    const [logoutError, setLogoutError] = useState('')

    const [blockedUsers, setBlockedUsers] = useState([])
    const [blockedLoading, setBlockedLoading] = useState(true)
    const [blockedError, setBlockedError] = useState('')
    const [blockedSuccess, setBlockedSuccess] = useState('')
    const [unblockingId, setUnblockingId] = useState(null)

    // Premium read receipts
    const [premiumLoading, setPremiumLoading] = useState(true)
    const [isPremium, setIsPremium] = useState(false)
    const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(false)
    const [readReceiptsSaving, setReadReceiptsSaving] = useState(false)
    const [readReceiptsError, setReadReceiptsError] = useState('')
    const [readReceiptsSuccess, setReadReceiptsSuccess] = useState('')

    const navigate = useNavigate()

    useEffect(() => {
        let active = true

        async function loadAccount() {
            try {
                const {
                    data: { user },
                    error
                } = await supabase.auth.getUser()

                if (error || !user) {
                    navigate('/login', { replace: true })
                    return
                }

                if (active) {
                    setUser(user)
                    setLoading(false)
                }
            } catch {
                if (active) {
                    setAccountError(
                        'We could not load your account information. Please try again.'
                    )
                    setLoading(false)
                }
            }
        }

        loadAccount()

        return () => {
            active = false
        }
    }, [navigate])

    useEffect(() => {
        if (!user) return

        let active = true

        async function loadPremiumSettings() {
            setPremiumLoading(true)
            setReadReceiptsError('')

            try {
                const { data: premiumData, error: premiumError } =
                    await supabase.rpc('has_active_premium')

                if (premiumError) throw premiumError

                if (!active) return

                const premiumStatus = premiumData === true
                setIsPremium(premiumStatus)

                if (!premiumStatus) {
                    setReadReceiptsEnabled(false)
                    return
                }

                const { data: profile, error: profileError } =
                    await supabase
                        .from('profiles')
                        .select('read_receipts_enabled')
                        .eq('id', user.id)
                        .single()

                if (profileError) throw profileError

                if (active) {
                    setReadReceiptsEnabled(
                        profile?.read_receipts_enabled === true
                    )
                }
            } catch (error) {
                console.error('Premium settings loading error:', error)

                if (active) {
                    setReadReceiptsError(
                        'We could not load your read receipt settings. Please try again.'
                    )
                }
            } finally {
                if (active) {
                    setPremiumLoading(false)
                }
            }
        }

        loadPremiumSettings()

        return () => {
            active = false
        }
    }, [user])

    useEffect(() => {
        if (!user) return

        let active = true

        async function loadBlockedUsers() {
            setBlockedLoading(true)
            setBlockedError('')

            try {
                const { data, error } = await supabase.rpc(
                    'get_my_blocked_users'
                )

                if (error) throw error

                const members = await Promise.all(
                    (data || []).map(async (member) => {
                        let photoUrl = null

                        if (member.profile_photo_path) {
                            if (
                                member.profile_photo_path.startsWith('http://') ||
                                member.profile_photo_path.startsWith('https://')
                            ) {
                                photoUrl = member.profile_photo_path
                            } else {
                                const { data: photoData, error: photoError } =
                                    await supabase.storage
                                        .from('profile-photos')
                                        .createSignedUrl(
                                            member.profile_photo_path,
                                            3600
                                        )

                                if (!photoError) {
                                    photoUrl = photoData?.signedUrl || null
                                }
                            }
                        }

                        return {
                            ...member,
                            photoUrl
                        }
                    })
                )

                if (active) {
                    setBlockedUsers(members)
                }
            } catch (error) {
                console.error('Blocked members loading error:', error)

                if (active) {
                    setBlockedError(
                        'We could not load your blocked members. Please try again.'
                    )
                }
            } finally {
                if (active) {
                    setBlockedLoading(false)
                }
            }
        }

        loadBlockedUsers()

        return () => {
            active = false
        }
    }, [user])

    function changeTheme(option) {
        setTheme(option)

        try {
            localStorage.setItem('velora-theme', option)
            window.dispatchEvent(
                new CustomEvent('velora-theme-change', {
                    detail: option
                })
            )
        } catch {
            setAccountError(
                'Your appearance preference could not be saved in this browser.'
            )
        }
    }

    async function handleReadReceiptsChange(enabled) {
        if (!isPremium || readReceiptsSaving) return

        setReadReceiptsSaving(true)
        setReadReceiptsError('')
        setReadReceiptsSuccess('')

        try {
            const { data, error } = await supabase.rpc(
                'set_read_receipts_enabled',
                {
                    p_enabled: enabled
                }
            )

            if (error) throw error

            if (data !== true) {
                throw new Error('The setting could not be saved.')
            }

            setReadReceiptsEnabled(enabled)

            setReadReceiptsSuccess(
                enabled
                    ? 'Read receipts are now enabled.'
                    : 'Read receipts are now disabled.'
            )
        } catch (error) {
            console.error('Read receipts update error:', error)

            setReadReceiptsError(
                error.message?.includes('active Premium')
                    ? 'An active Premium subscription is required to change this setting.'
                    : 'We could not update your read receipt preference. Please try again.'
            )
        } finally {
            setReadReceiptsSaving(false)
        }
    }

    async function handleUnblock(member) {
        const confirmed = window.confirm(
            `Are you sure you want to unblock ${member.display_name || 'this member'}?`
        )

        if (!confirmed) return

        setUnblockingId(member.blocked_id)
        setBlockedError('')
        setBlockedSuccess('')

        try {
            const { error } = await supabase
                .from('blocked_users')
                .delete()
                .eq('blocker_id', user.id)
                .eq('blocked_id', member.blocked_id)

            if (error) throw error

            setBlockedUsers((previous) =>
                previous.filter(
                    (item) => item.blocked_id !== member.blocked_id
                )
            )

            setBlockedSuccess(
                `${member.display_name || 'Member'} has been unblocked.`
            )
        } catch (error) {
            console.error('Unblock error:', error)

            setBlockedError(
                'We could not unblock this member. Please try again.'
            )
        } finally {
            setUnblockingId(null)
        }
    }

    async function handleLogout() {
        const confirmed = window.confirm(
            'Are you sure you want to log out of KAYTOW?'
        )

        if (!confirmed) return

        setLoggingOut(true)
        setLogoutError('')

        try {
            const { error } = await supabase.auth.signOut()

            if (error) throw error

            navigate('/login', { replace: true })
        } catch (error) {
            console.error('Logout error:', error)

            setLogoutError(
                'We could not log you out. Please try again.'
            )
            setLoggingOut(false)
        }
    }

    if (loading) {
        return (
            <main className="velora-settings settings-message">
                Loading your settings...
            </main>
        )
    }

    if (accountError && !user) {
        return (
            <main className="velora-settings settings-message">
                <div>
                    <p>{accountError}</p>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="settings-button"
                    >
                        Try again
                    </button>
                </div>
            </main>
        )
    }

    const emailVerified = Boolean(user?.email_confirmed_at)

    const memberSince = user?.created_at
        ? new Date(user.created_at).toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        })
        : 'Unavailable'

    return (
        <main className="velora-settings">
            <style>{`
                .velora-settings {
                    --settings-bg: #F5F0E8;
                    --settings-card: #fffdf9;
                    --settings-text: #252323;
                    --settings-muted: #817970;
                    --settings-border: #e9dfd2;
                    --settings-accent: #793D4D;

                    min-height: 100vh;
                    background: var(--settings-bg);
                    color: var(--settings-text);
                    font-family: Arial, sans-serif;
                    padding-bottom: 70px;
                }

                .velora-settings * {
                    box-sizing: border-box;
                }

                html[data-theme="dark"] .velora-settings {
                    --settings-bg: #181617;
                    --settings-card: #292326;
                    --settings-text: #F3ECE8;
                    --settings-muted: #BDB2B0;
                    --settings-border: #403538;
                    --settings-accent: #D49AA8;
                }

                .settings-message {
                    display: grid;
                    place-items: center;
                    padding: 25px;
                    text-align: center;
                }

                .settings-navbar {
                    height: 82px;
                    padding: 0 7%;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    border-bottom: 1px solid var(--settings-border);
                }

                .settings-logo {
                    color: var(--settings-accent);
                    text-decoration: none;
                    font-family: Georgia, serif;
                    font-size: 29px;
                    letter-spacing: 4px;
                    font-weight: bold;
                }

                .settings-back {
                    color: var(--settings-accent);
                    text-decoration: none;
                    font-size: 13px;
                }

                .settings-container {
                    max-width: 850px;
                    margin: 65px auto;
                    padding: 0 25px;
                }

                .settings-heading {
                    margin-bottom: 38px;
                }

                .settings-label {
                    color: var(--settings-accent);
                    font-size: 11px;
                    font-weight: bold;
                    letter-spacing: 3px;
                    margin-bottom: 15px;
                }

                .settings-heading h1 {
                    font-family: Georgia, serif;
                    font-size: 43px;
                    font-weight: normal;
                    margin-bottom: 12px;
                }

                .settings-heading p {
                    color: var(--settings-muted);
                    font-size: 14px;
                    line-height: 1.7;
                }

                .settings-card {
                    background: var(--settings-card);
                    border: 1px solid var(--settings-border);
                    border-radius: 8px;
                    padding: 30px;
                    margin-bottom: 22px;
                }

                .settings-card h2 {
                    font-family: Georgia, serif;
                    font-size: 22px;
                    font-weight: normal;
                    margin-bottom: 9px;
                }

                .settings-description {
                    color: var(--settings-muted);
                    font-size: 13px;
                    line-height: 1.7;
                    margin-bottom: 22px;
                }

                .settings-account-row {
                    padding: 17px 0;
                    border-top: 1px solid var(--settings-border);
                }

                .settings-account-row span {
                    display: block;
                    color: var(--settings-muted);
                    font-size: 12px;
                    margin-bottom: 7px;
                }

                .settings-account-row strong {
                    font-size: 14px;
                    font-weight: normal;
                    overflow-wrap: anywhere;
                }

                .settings-button {
                    padding: 12px 19px;
                    border: 1px solid var(--settings-accent);
                    background: transparent;
                    color: var(--settings-accent);
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 13px;
                }

                .settings-button:hover {
                    background: var(--settings-accent);
                    color: white;
                }

                .settings-theme-options {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 12px;
                }

                .settings-theme-options button {
                    padding: 12px 20px;
                    border: 1px solid var(--settings-border);
                    border-radius: 4px;
                    background: transparent;
                    color: var(--settings-text);
                    cursor: pointer;
                    font-size: 13px;
                }

                .settings-theme-options button.active {
                    background: var(--settings-accent);
                    color: white;
                    border-color: var(--settings-accent);
                }

                .settings-theme-options button:focus-visible,
                .settings-button:focus-visible,
                .settings-delete-button:focus-visible,
                .settings-unblock-button:focus-visible,
                .settings-logout-button:focus-visible,
                .settings-receipts-toggle:focus-visible {
                    outline: 2px solid var(--settings-accent);
                    outline-offset: 3px;
                }

                .settings-danger {
                    border-color: #e7caca;
                }

                .settings-danger h2 {
                    color: #a13d3d;
                }

                .settings-danger p {
                    color: var(--settings-muted);
                    font-size: 13px;
                    line-height: 1.8;
                    margin-bottom: 20px;
                }

                .settings-delete-button {
                    background: transparent;
                    border: 1px solid #a13d3d;
                    color: #a13d3d;
                    padding: 12px 20px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 13px;
                }

                .settings-delete-button:hover {
                    background: #a13d3d;
                    color: white;
                }

                .settings-logout-button {
                    background: transparent;
                    border: 1px solid #a13d3d;
                    color: #a13d3d;
                    padding: 12px 20px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 13px;
                    font-weight: bold;
                }

                .settings-logout-button:hover:not(:disabled) {
                    background: #a13d3d;
                    color: white;
                }

                .settings-logout-button:disabled {
                    opacity: 0.55;
                    cursor: not-allowed;
                }

                .settings-logout-error {
                    color: #a13d3d;
                    font-size: 13px;
                    line-height: 1.6;
                    margin-bottom: 15px;
                }

                .settings-footer {
                    text-align: center;
                    color: var(--settings-muted);
                    font-size: 12px;
                    padding: 25px;
                }

                .settings-theme-note {
                    color: var(--settings-muted);
                    font-size: 12px;
                    margin-top: 16px;
                    line-height: 1.6;
                }

                .settings-blocked-list {
                    border-top: 1px solid var(--settings-border);
                }

                .settings-blocked-member {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 15px;
                    padding: 17px 0;
                    border-bottom: 1px solid var(--settings-border);
                }

                .settings-blocked-person {
                    display: flex;
                    align-items: center;
                    gap: 13px;
                    min-width: 0;
                }

                .settings-blocked-photo {
                    width: 49px;
                    height: 49px;
                    border-radius: 50%;
                    object-fit: cover;
                    flex-shrink: 0;
                    background: var(--settings-border);
                }

                .settings-blocked-placeholder {
                    width: 49px;
                    height: 49px;
                    border-radius: 50%;
                    display: grid;
                    place-items: center;
                    flex-shrink: 0;
                    background: var(--settings-border);
                    color: var(--settings-accent);
                    font-family: Georgia, serif;
                    font-size: 20px;
                }

                .settings-blocked-name {
                    font-size: 14px;
                    font-weight: bold;
                    overflow-wrap: anywhere;
                }

                .settings-blocked-date {
                    color: var(--settings-muted);
                    font-size: 11px;
                    margin-top: 5px;
                }

                .settings-unblock-button {
                    padding: 9px 14px;
                    border: 1px solid var(--settings-accent);
                    background: transparent;
                    color: var(--settings-accent);
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 12px;
                    flex-shrink: 0;
                }

                .settings-unblock-button:hover:not(:disabled) {
                    background: var(--settings-accent);
                    color: white;
                }

                .settings-unblock-button:disabled {
                    opacity: 0.55;
                    cursor: not-allowed;
                }

                .settings-blocked-message {
                    color: var(--settings-muted);
                    font-size: 13px;
                    line-height: 1.7;
                    padding: 16px 0 4px;
                }

                .settings-blocked-error {
                    color: #a13d3d;
                    font-size: 13px;
                    line-height: 1.6;
                    margin-bottom: 15px;
                }

                .settings-blocked-success {
                    color: #32734b;
                    font-size: 13px;
                    line-height: 1.6;
                    margin-bottom: 15px;
                }

                .settings-receipts-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 20px;
                    padding-top: 18px;
                    border-top: 1px solid var(--settings-border);
                }

                .settings-receipts-copy {
                    min-width: 0;
                }

                .settings-receipts-title {
                    display: block;
                    font-size: 14px;
                    font-weight: bold;
                    margin-bottom: 6px;
                }

                .settings-receipts-help {
                    display: block;
                    color: var(--settings-muted);
                    font-size: 12px;
                    line-height: 1.7;
                }

                .settings-receipts-toggle {
                    appearance: none;
                    -webkit-appearance: none;
                    width: 48px;
                    height: 27px;
                    flex-shrink: 0;
                    border: 1px solid var(--settings-border);
                    border-radius: 30px;
                    background: var(--settings-border);
                    position: relative;
                    cursor: pointer;
                    transition: background 0.2s ease;
                }

                .settings-receipts-toggle::before {
                    content: '';
                    position: absolute;
                    width: 19px;
                    height: 19px;
                    left: 3px;
                    top: 3px;
                    border-radius: 50%;
                    background: white;
                    transition: transform 0.2s ease;
                }

                .settings-receipts-toggle:checked {
                    background: var(--settings-accent);
                    border-color: var(--settings-accent);
                }

                .settings-receipts-toggle:checked::before {
                    transform: translateX(21px);
                }

                .settings-receipts-toggle:disabled {
                    opacity: 0.55;
                    cursor: not-allowed;
                }

                .settings-receipts-status {
                    color: var(--settings-muted);
                    font-size: 12px;
                    margin-top: 15px;
                    line-height: 1.6;
                }

                .settings-receipts-error {
                    color: #a13d3d;
                    font-size: 13px;
                    line-height: 1.6;
                    margin-top: 15px;
                }

                .settings-receipts-success {
                    color: #32734b;
                    font-size: 13px;
                    line-height: 1.6;
                    margin-top: 15px;
                }

                @media (max-width: 600px) {
                    .settings-navbar {
                        padding: 0 5%;
                        height: 72px;
                    }

                    .settings-logo {
                        font-size: 24px;
                    }

                    .settings-container {
                        margin-top: 45px;
                    }

                    .settings-heading h1 {
                        font-size: 36px;
                    }

                    .settings-card {
                        padding: 23px;
                    }

                    .settings-blocked-member {
                        gap: 10px;
                    }

                    .settings-blocked-person {
                        gap: 9px;
                    }

                    .settings-blocked-photo,
                    .settings-blocked-placeholder {
                        width: 42px;
                        height: 42px;
                    }

                    .settings-unblock-button {
                        padding: 9px 10px;
                    }

                    .settings-receipts-row {
                        gap: 12px;
                    }
                }
            `}</style>

            <nav className="settings-navbar">
                <Link to="/" className="settings-logo">
                    KAYTOW
                </Link>

                <Link to="/dashboard" className="settings-back">
                    ← Back to dashboard
                </Link>
            </nav>

            <section className="settings-container">
                <div className="settings-heading">
                    <div className="settings-label">
                        YOUR EXPERIENCE
                    </div>

                    <h1>Settings</h1>

                    <p>
                        Manage your account and personalise
                        your KAYTOW experience.
                    </p>
                </div>

                <section className="settings-card">
                    <h2>Account information</h2>

                    <p className="settings-description">
                        Your account details and information.
                    </p>

                    <div className="settings-account-row">
                        <span>Email address</span>
                        <strong>{user.email || 'Unavailable'}</strong>
                    </div>

                    <div className="settings-account-row">
                        <span>Account status</span>
                        <strong>Active</strong>
                    </div>

                    <div className="settings-account-row">
                        <span>Email verification</span>
                        <strong>
                            {emailVerified ? 'Verified' : 'Not verified'}
                        </strong>
                    </div>

                    <div className="settings-account-row">
                        <span>Member since</span>
                        <strong>{memberSince}</strong>
                    </div>
                </section>

                <section className="settings-card">
                    <h2>Profile settings</h2>

                    <p className="settings-description">
                        Manage your personal information,
                        introduction and profile photo.
                    </p>

                    <button
                        className="settings-button"
                        type="button"
                        onClick={() => navigate('/edit-profile')}
                    >
                        Manage profile
                    </button>
                </section>

                <section className="settings-card">
                    <h2>Blocked members</h2>

                    <p className="settings-description">
                        Members you block won't appear in your Discovery
                        or Matches. You can unblock them here whenever
                        you change your mind.
                    </p>

                    {blockedError && (
                        <p className="settings-blocked-error" role="alert">
                            {blockedError}
                        </p>
                    )}

                    {blockedSuccess && (
                        <p className="settings-blocked-success" role="status">
                            {blockedSuccess}
                        </p>
                    )}

                    {blockedLoading ? (
                        <p className="settings-blocked-message">
                            Loading your blocked members...
                        </p>
                    ) : blockedUsers.length === 0 ? (
                        <p className="settings-blocked-message">
                            You haven't blocked anyone. Members you block
                            will appear here.
                        </p>
                    ) : (
                        <div className="settings-blocked-list">
                            {blockedUsers.map((member) => (
                                <div
                                    className="settings-blocked-member"
                                    key={member.blocked_id}
                                >
                                    <div className="settings-blocked-person">
                                        {member.photoUrl ? (
                                            <img
                                                src={member.photoUrl}
                                                alt=""
                                                className="settings-blocked-photo"
                                            />
                                        ) : (
                                            <div className="settings-blocked-placeholder">
                                                {(member.display_name || '?')
                                                    .charAt(0)
                                                    .toUpperCase()}
                                            </div>
                                        )}

                                        <div>
                                            <div className="settings-blocked-name">
                                                {member.display_name || 'KAYTOW member'}
                                            </div>

                                            <div className="settings-blocked-date">
                                                Blocked{' '}
                                                {member.blocked_at
                                                    ? new Date(
                                                        member.blocked_at
                                                    ).toLocaleDateString()
                                                    : ''}
                                            </div>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        className="settings-unblock-button"
                                        disabled={
                                            unblockingId === member.blocked_id
                                        }
                                        onClick={() => handleUnblock(member)}
                                    >
                                        {unblockingId === member.blocked_id
                                            ? 'Unblocking...'
                                            : 'Unblock'}
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                {!premiumLoading && isPremium && (
                    <section className="settings-card">
                        <h2>Read receipts</h2>

                        <p className="settings-description">
                            Choose whether people you chat with can see
                            when you've read their messages.
                        </p>

                        <div className="settings-receipts-row">
                            <div className="settings-receipts-copy">
                                <span className="settings-receipts-title">
                                    Enable read receipts
                                </span>

                                <span className="settings-receipts-help">
                                    {readReceiptsEnabled
                                        ? 'People you chat with may see when you have read their messages, provided they also have Premium and have enabled read receipts.'
                                        : 'Your read activity is private. You also will not be able to see other people’s read receipts.'}
                                </span>
                            </div>

                            <input
                                type="checkbox"
                                className="settings-receipts-toggle"
                                checked={readReceiptsEnabled}
                                disabled={readReceiptsSaving}
                                onChange={(event) =>
                                    handleReadReceiptsChange(
                                        event.target.checked
                                    )
                                }
                                aria-label="Enable read receipts"
                            />
                        </div>

                        {readReceiptsSaving && (
                            <p className="settings-receipts-status" role="status">
                                Saving your preference...
                            </p>
                        )}

                        {readReceiptsError && (
                            <p className="settings-receipts-error" role="alert">
                                {readReceiptsError}
                            </p>
                        )}

                        {readReceiptsSuccess && (
                            <p className="settings-receipts-success" role="status">
                                {readReceiptsSuccess}
                            </p>
                        )}
                    </section>
                )}

                <section className="settings-card">
                    <h2>Appearance</h2>

                    <p className="settings-description">
                        Choose how KAYTOW looks on your device.
                    </p>

                    <div className="settings-theme-options">
                        {['light', 'dark', 'system'].map((option) => (
                            <button
                                key={option}
                                type="button"
                                aria-pressed={theme === option}
                                className={theme === option ? 'active' : ''}
                                onClick={() => changeTheme(option)}
                            >
                                {option.charAt(0).toUpperCase() + option.slice(1)}
                            </button>
                        ))}
                    </div>

                    <p className="settings-theme-note">
                        System mode automatically follows your device's
                        light or dark appearance preference.
                    </p>
                </section>

                <section className="settings-card">
                    <h2>Log out</h2>

                    <p className="settings-description">
                        Log out of your KAYTOW account on this device.
                        You can log back in whenever you want.
                    </p>

                    {logoutError && (
                        <p className="settings-logout-error" role="alert">
                            {logoutError}
                        </p>
                    )}

                    <button
                        type="button"
                        className="settings-logout-button"
                        onClick={handleLogout}
                        disabled={loggingOut}
                    >
                        {loggingOut ? 'Logging out...' : 'Log out'}
                    </button>
                </section>

                <section className="settings-card settings-danger">
                    <h2>Delete account</h2>

                    <p>
                        Permanently delete your KAYTOW account,
                        profile information and profile photos.
                        This action cannot be undone.
                    </p>

                    <button
                        type="button"
                        className="settings-delete-button"
                        onClick={() => alert('Account deletion will be connected soon.')}
                    >
                        Delete my account
                    </button>
                </section>
            </section>

            <footer className="settings-footer">
                © {new Date().getFullYear()} KAYTOW. All rights reserved.
            </footer>
        </main>
    )
}

export default Settings
