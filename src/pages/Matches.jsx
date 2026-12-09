
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function Matches() {
    const [matches, setMatches] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [matchToDelete, setMatchToDelete] = useState(null)
    const [deletingMatchId, setDeletingMatchId] = useState(null)
    const [deleteError, setDeleteError] = useState('')
    const navigate = useNavigate()

    useEffect(() => {
        let active = true

        async function loadMatches() {
            try {
                const {
                    data: { user },
                    error: authError
                } = await supabase.auth.getUser()

                if (authError || !user) {
                    navigate('/login', { replace: true })
                    return
                }

                const { data, error: matchesError } = await supabase
                    .rpc('get_my_matches')

                if (matchesError) {
                    throw matchesError
                }

                const matchProfiles = data || []

                if (matchProfiles.length === 0) {
                    if (active) {
                        setMatches([])
                        setLoading(false)
                    }
                    return
                }

                const profileIds = matchProfiles.map(
                    match => match.profile_id
                )

                const { data: photos, error: photoError } = await supabase
                    .from('profile_photos')
                    .select('profile_id, storage_path, display_order')
                    .in('profile_id', profileIds)
                    .order('display_order', { ascending: true })

                if (photoError) {
                    throw photoError
                }

                const photoMap = {}

                for (const photo of photos || []) {
                    if (!photoMap[photo.profile_id]) {
                        photoMap[photo.profile_id] = photo.storage_path
                    }
                }

                const matchesWithPhotos = await Promise.all(
                    matchProfiles.map(async match => {
                        const photoPath =
                            photoMap[match.profile_id] ||
                            match.profile_photo_path

                        let photoUrl = ''

                        if (photoPath) {
                            const {
                                data: signedPhoto,
                                error: signedError
                            } = await supabase.storage
                                .from('profile-photos')
                                .createSignedUrl(photoPath, 3600)

                            if (!signedError) {
                                photoUrl = signedPhoto?.signedUrl || ''
                            }
                        }

                        return {
                            ...match,
                            photoUrl
                        }
                    })
                )

                if (active) {
                    setMatches(matchesWithPhotos)
                    setLoading(false)
                }
            } catch (err) {
                console.error('Matches error:', err)

                if (active) {
                    setError(
                        'We could not load your matches right now. Please try again.'
                    )
                    setLoading(false)
                }
            }
        }

        loadMatches()

        return () => {
            active = false
        }
    }, [navigate])

    function openDeleteConfirmation(match) {
        setDeleteError('')
        setMatchToDelete(match)
    }

    async function handleDeleteMatch() {
        if (!matchToDelete || deletingMatchId) {
            return
        }

        const matchId = matchToDelete.match_id

        try {
            setDeletingMatchId(matchId)
            setDeleteError('')

            const { data, error: deleteError } = await supabase
                .rpc('delete_my_match', {
                    p_match_id: matchId
                })

            if (deleteError) {
                throw deleteError
            }

            if (data === false) {
                throw new Error(
                    'This match could not be found. It may already have been deleted.'
                )
            }

            setMatches(current =>
                current.filter(match => match.match_id !== matchId)
            )

            setMatchToDelete(null)
        } catch (err) {
            console.error('Delete match error:', err)

            setDeleteError(
                err.message ||
                'We could not delete this match. Please try again.'
            )
        } finally {
            setDeletingMatchId(null)
        }
    }

    return (
        <>
            <style>{`
                .velora-matches {
                    --matches-bg: #F5F0E8;
                    --matches-card: #fffdf9;
                    --matches-text: #252323;
                    --matches-muted: #756d65;
                    --matches-border: #e8dfd3;
                    --matches-accent: #793D4D;
                    --matches-soft: #eee5d9;
                    --matches-danger: #a43e46;

                    min-height: 100vh;
                    padding: 65px 7% 90px;
                    background: var(--matches-bg);
                    color: var(--matches-text);
                    font-family: Arial, sans-serif;
                }

                html[data-theme="dark"] .velora-matches {
                    --matches-bg: #181617;
                    --matches-card: #292326;
                    --matches-text: #F3ECE8;
                    --matches-muted: #BDB2B0;
                    --matches-border: #403538;
                    --matches-accent: #D49AA8;
                    --matches-soft: #393033;
                    --matches-danger: #e58b91;
                }

                .velora-matches * {
                    box-sizing: border-box;
                }

                .matches-top {
                    max-width: 1200px;
                    margin: 0 auto 40px;
                }

                .matches-back {
                    display: inline-block;
                    color: var(--matches-accent);
                    text-decoration: none;
                    font-size: 13px;
                    margin-bottom: 35px;
                }

                .matches-back:hover {
                    text-decoration: underline;
                }

                .matches-label {
                    color: var(--matches-accent);
                    font-size: 11px;
                    font-weight: bold;
                    letter-spacing: 3px;
                    margin-bottom: 16px;
                }

                .matches-top h1 {
                    font-family: Georgia, serif;
                    font-size: clamp(38px, 5vw, 58px);
                    font-weight: normal;
                    margin-bottom: 15px;
                }

                .matches-description {
                    max-width: 600px;
                    color: var(--matches-muted);
                    font-size: 15px;
                    line-height: 1.8;
                }

                .matches-grid {
                    max-width: 1200px;
                    margin: auto;
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 25px;
                }

                .match-card {
                    background: var(--matches-card);
                    border: 1px solid var(--matches-border);
                    border-radius: 8px;
                    overflow: hidden;
                    transition: transform 0.2s, border-color 0.2s;
                }

                .match-card:hover {
                    transform: translateY(-4px);
                    border-color: var(--matches-accent);
                }

                .match-card-link {
                    display: block;
                    color: inherit;
                    text-decoration: none;
                }

                .match-card-link:focus-visible {
                    outline: 3px solid var(--matches-accent);
                    outline-offset: -3px;
                }

                .match-photo {
                    width: 100%;
                    aspect-ratio: 4 / 5;
                    background: var(--matches-soft);
                    display: grid;
                    place-items: center;
                    overflow: hidden;
                }

                .match-photo img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .match-photo-placeholder {
                    color: var(--matches-accent);
                    font-family: Georgia, serif;
                    font-size: 55px;
                }

                .match-content {
                    padding: 22px 22px 10px;
                }

                .match-content h2 {
                    font-family: Georgia, serif;
                    font-size: 23px;
                    font-weight: normal;
                    margin-bottom: 10px;
                }

                .match-location {
                    color: var(--matches-accent);
                    font-size: 12px;
                    margin-bottom: 14px;
                }

                .match-date {
                    color: var(--matches-muted);
                    font-size: 12px;
                    line-height: 1.7;
                }

                .match-card-actions {
                    padding: 12px 22px 22px;
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                }

                .match-message-button {
                    display: block;
                    width: 100%;
                    padding: 13px 20px;
                    background: var(--matches-accent);
                    color: white;
                    text-align: center;
                    text-decoration: none;
                    border-radius: 4px;
                    font-size: 13px;
                    font-weight: bold;
                    transition: opacity 0.2s;
                }

                .match-message-button:hover {
                    opacity: 0.85;
                }

                .match-message-button:focus-visible {
                    outline: 3px solid var(--matches-accent);
                    outline-offset: 3px;
                }

                .match-delete-button {
                    width: 100%;
                    padding: 11px 20px;
                    background: transparent;
                    color: var(--matches-danger);
                    border: 1px solid var(--matches-border);
                    border-radius: 4px;
                    font-size: 12px;
                    font-weight: bold;
                    cursor: pointer;
                    transition: background 0.2s, border-color 0.2s;
                }

                .match-delete-button:hover {
                    background: var(--matches-soft);
                    border-color: var(--matches-danger);
                }

                .match-delete-button:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                .matches-empty {
                    max-width: 550px;
                    margin: 80px auto;
                    text-align: center;
                }

                .matches-empty-icon {
                    font-size: 45px;
                    margin-bottom: 20px;
                }

                .matches-empty h2 {
                    font-family: Georgia, serif;
                    font-size: 29px;
                    font-weight: normal;
                    margin-bottom: 14px;
                }

                .matches-empty p {
                    color: var(--matches-muted);
                    font-size: 14px;
                    line-height: 1.8;
                }

                .matches-action {
                    display: inline-block;
                    margin-top: 22px;
                    padding: 13px 25px;
                    background: var(--matches-accent);
                    color: white;
                    text-decoration: none;
                    border-radius: 4px;
                    font-size: 13px;
                }

                .matches-action:hover {
                    opacity: 0.9;
                }

                .matches-loading {
                    min-height: 45vh;
                    display: grid;
                    place-items: center;
                    color: var(--matches-accent);
                }

                .matches-error {
                    max-width: 550px;
                    margin: 70px auto;
                    text-align: center;
                }

                .matches-error h2 {
                    font-family: Georgia, serif;
                    font-size: 29px;
                    font-weight: normal;
                    margin-bottom: 14px;
                }

                .matches-error p {
                    color: var(--matches-muted);
                    line-height: 1.8;
                }

                .matches-retry {
                    margin-top: 20px;
                    padding: 12px 25px;
                    background: var(--matches-accent);
                    border: none;
                    border-radius: 4px;
                    color: white;
                    cursor: pointer;
                }

                .match-confirm-overlay {
                    position: fixed;
                    inset: 0;
                    z-index: 1000;
                    background: rgba(0, 0, 0, 0.65);
                    display: grid;
                    place-items: center;
                    padding: 20px;
                }

                .match-confirm-box {
                    width: 100%;
                    max-width: 430px;
                    padding: 32px;
                    background: var(--matches-card);
                    color: var(--matches-text);
                    border: 1px solid var(--matches-border);
                    border-radius: 8px;
                    box-shadow: 0 15px 50px rgba(0, 0, 0, 0.2);
                }

                .match-confirm-icon {
                    font-family: Georgia, serif;
                    font-size: 35px;
                    color: var(--matches-danger);
                    margin-bottom: 15px;
                }

                .match-confirm-box h2 {
                    font-family: Georgia, serif;
                    font-size: 27px;
                    font-weight: normal;
                    margin: 0 0 15px;
                }

                .match-confirm-box p {
                    color: var(--matches-muted);
                    font-size: 13px;
                    line-height: 1.8;
                    margin-bottom: 12px;
                }

                .match-confirm-warning {
                    padding: 13px;
                    background: var(--matches-soft);
                    border-radius: 5px;
                    color: var(--matches-text) !important;
                    font-size: 12px !important;
                }

                .match-confirm-error {
                    color: var(--matches-danger) !important;
                    margin-top: 12px;
                }

                .match-confirm-actions {
                    display: flex;
                    gap: 10px;
                    margin-top: 25px;
                }

                .match-confirm-actions button {
                    flex: 1;
                    padding: 13px 10px;
                    border-radius: 4px;
                    font-size: 12px;
                    font-weight: bold;
                    cursor: pointer;
                }

                .match-cancel-button {
                    background: transparent;
                    color: var(--matches-text);
                    border: 1px solid var(--matches-border);
                }

                .match-confirm-delete-button {
                    background: var(--matches-danger);
                    color: white;
                    border: 1px solid var(--matches-danger);
                }

                .match-confirm-actions button:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                @media (max-width: 900px) {
                    .matches-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                }

                @media (max-width: 600px) {
                    .velora-matches {
                        padding: 45px 20px 70px;
                    }

                    .matches-grid {
                        grid-template-columns: 1fr;
                        gap: 20px;
                    }

                    .match-photo {
                        aspect-ratio: 4 / 4.5;
                    }

                    .match-confirm-box {
                        padding: 25px 20px;
                    }
                }
            `}</style>

            <main className="velora-matches">
                <div className="matches-top">
                    <Link to="/dashboard" className="matches-back">
                        ← Back to dashboard
                    </Link>

                    <div className="matches-label">
                        YOUR CONNECTIONS
                    </div>

                    <h1>Your matches.</h1>

                    <p className="matches-description">
                        Every great connection starts somewhere.
                        Here's where your mutual interests begin.
                    </p>
                </div>

                {loading && (
                    <div className="matches-loading">
                        Finding your matches...
                    </div>
                )}

                {!loading && error && (
                    <div className="matches-error">
                        <h2>Something went wrong.</h2>
                        <p>{error}</p>

                        <button
                            type="button"
                            className="matches-retry"
                            onClick={() => window.location.reload()}
                        >
                            Try again
                        </button>
                    </div>
                )}

                {!loading && !error && matches.length === 0 && (
                    <div className="matches-empty">
                        <div className="matches-empty-icon">♡</div>

                        <h2>Your story starts with a connection.</h2>

                        <p>
                            You don't have any matches yet.
                            Keep discovering people and see where
                            mutual interest takes you.
                        </p>

                        <Link to="/discovery" className="matches-action">
                            Discover people
                        </Link>
                    </div>
                )}

                {!loading && !error && matches.length > 0 && (
                    <section className="matches-grid">
                        {matches.map(match => (
                            <article
                                className="match-card"
                                key={match.match_id}
                            >
                                <Link
                                    to={`/profile/${match.profile_id}`}
                                    className="match-card-link"
                                    aria-label={`View ${match.display_name}'s profile`}
                                >
                                    <div className="match-photo">
                                        {match.photoUrl ? (
                                            <img
                                                src={match.photoUrl}
                                                alt={`${match.display_name}'s profile`}
                                            />
                                        ) : (
                                            <div className="match-photo-placeholder">
                                                {match.display_name
                                                    ?.charAt(0)
                                                    .toUpperCase() || 'V'}
                                            </div>
                                        )}
                                    </div>

                                    <div className="match-content">
                                        <h2>{match.display_name}</h2>

                                        <div className="match-location">
                                            {[match.city, match.country]
                                                .filter(Boolean)
                                                .join(', ')}
                                        </div>

                                        <div className="match-date">
                                            Matched on{' '}
                                            {new Date(
                                                match.matched_at
                                            ).toLocaleDateString(undefined, {
                                                day: 'numeric',
                                                month: 'long',
                                                year: 'numeric'
                                            })}
                                        </div>
                                    </div>
                                </Link>

                                <div className="match-card-actions">
                                    <Link
                                        to={`/chat/${match.match_id}`}
                                        className="match-message-button"
                                    >
                                        Message
                                    </Link>

                                    <button
                                        type="button"
                                        className="match-delete-button"
                                        onClick={() =>
                                            openDeleteConfirmation(match)
                                        }
                                        disabled={deletingMatchId !== null}
                                    >
                                        Delete Match
                                    </button>
                                </div>
                            </article>
                        ))}
                    </section>
                )}
            </main>

            {matchToDelete && (
                <div
                    className="match-confirm-overlay"
                    onMouseDown={event => {
                        if (
                            event.target === event.currentTarget &&
                            !deletingMatchId
                        ) {
                            setMatchToDelete(null)
                            setDeleteError('')
                        }
                    }}
                >
                    <div
                        className="match-confirm-box"
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="delete-match-title"
                        aria-describedby="delete-match-description"
                    >
                        <div className="match-confirm-icon">♡</div>

                        <h2 id="delete-match-title">
                            Delete this match?
                        </h2>

                        <p id="delete-match-description">
                            Are you sure you want to delete your match
                            with <strong>{matchToDelete.display_name}</strong>?
                        </p>

                        <p className="match-confirm-warning">
                            This will remove the match for both of you.
                            Your conversation and all its messages will
                            be permanently deleted. This action cannot
                            be undone.
                        </p>

                        {deleteError && (
                            <p className="match-confirm-error">
                                {deleteError}
                            </p>
                        )}

                        <div className="match-confirm-actions">
                            <button
                                type="button"
                                className="match-cancel-button"
                                onClick={() => {
                                    setMatchToDelete(null)
                                    setDeleteError('')
                                }}
                                disabled={deletingMatchId !== null}
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                className="match-confirm-delete-button"
                                onClick={handleDeleteMatch}
                                disabled={deletingMatchId !== null}
                            >
                                {deletingMatchId !== null
                                    ? 'Deleting...'
                                    : 'Yes, Delete Match'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}

export default Matches
