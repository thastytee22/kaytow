
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function ViewProfile() {
    const { profileId } = useParams()
    const navigate = useNavigate()
    const location = useLocation()
    const requestedReturnTo = location.state?.returnTo
    const returnTo =
        requestedReturnTo === '/messages' ||
            (typeof requestedReturnTo === 'string' &&
                requestedReturnTo.startsWith('/chat/'))
            ? requestedReturnTo
            : '/discovery'
    const cameFromMessages = returnTo === '/messages'
    const cameFromChat = returnTo.startsWith('/chat/')
    const backLabel = cameFromChat
        ? '← Back to Chat'
        : cameFromMessages
            ? '← Back to Messages'
            : '← Back to discovery'

    const [profile, setProfile] = useState(null)
    const [photos, setPhotos] = useState([])
    const [selectedPhoto, setSelectedPhoto] = useState(0)
    const [lightboxOpen, setLightboxOpen] = useState(false)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const [currentUser, setCurrentUser] = useState(null)
    const [showBlockConfirm, setShowBlockConfirm] = useState(false)
    const [showReportForm, setShowReportForm] = useState(false)
    const [blocking, setBlocking] = useState(false)
    const [submittingReport, setSubmittingReport] = useState(false)
    const [reportReason, setReportReason] = useState('')
    const [reportDetails, setReportDetails] = useState('')
    const [actionError, setActionError] = useState('')
    const [actionSuccess, setActionSuccess] = useState('')

    useEffect(() => {
        let active = true

        async function loadProfile() {
            try {
                const {
                    data: { user },
                    error: authError
                } = await supabase.auth.getUser()

                if (authError || !user) {
                    navigate('/login', { replace: true })
                    return
                }

                if (active) {
                    setCurrentUser(user)
                }

                const { data, error: profileError } = await supabase
                    .rpc('get_public_profile', {
                        p_profile_id: profileId
                    })

                if (profileError) {
                    throw profileError
                }

                const publicProfile = data?.[0]

                if (!publicProfile) {
                    if (active) {
                        setError(
                            'This profile is unavailable or you cannot view it.'
                        )
                        setLoading(false)
                    }
                    return
                }

                const { data: photoData, error: photoError } =
                    await supabase
                        .from('profile_photos')
                        .select('storage_path, display_order')
                        .eq('profile_id', profileId)
                        .order('display_order', { ascending: true })

                if (photoError) {
                    throw photoError
                }

                const photoPaths = (photoData || [])
                    .map(photo => photo.storage_path)
                    .filter(Boolean)

                if (
                    photoPaths.length === 0 &&
                    publicProfile.profile_photo_path
                ) {
                    photoPaths.push(publicProfile.profile_photo_path)
                }

                const photoResults = await Promise.all(
                    photoPaths.slice(0, 6).map(async path => {
                        const { data: signedPhoto, error: signedError } =
                            await supabase.storage
                                .from('profile-photos')
                                .createSignedUrl(path, 3600)

                        if (signedError) {
                            console.error(
                                'Could not load profile photo:',
                                signedError
                            )
                            return null
                        }

                        return signedPhoto?.signedUrl || null
                    })
                )

                const validPhotos = photoResults.filter(Boolean)

                if (active) {
                    setProfile(publicProfile)
                    setPhotos(validPhotos)
                    setLoading(false)
                }
            } catch (err) {
                console.error('View profile error:', err)

                if (active) {
                    setError(
                        'We could not load this profile right now. Please try again.'
                    )
                    setLoading(false)
                }
            }
        }

        if (profileId) {
            loadProfile()
        } else {
            setError('This profile could not be found.')
            setLoading(false)
        }

        return () => {
            active = false
        }
    }, [profileId, navigate])

    function showPreviousPhoto() {
        setSelectedPhoto(current =>
            current === 0 ? photos.length - 1 : current - 1
        )
    }

    function showNextPhoto() {
        setSelectedPhoto(current =>
            current === photos.length - 1 ? 0 : current + 1
        )
    }

    async function handleBlockUser() {
        if (!currentUser || !profileId || blocking) return

        setBlocking(true)
        setActionError('')

        try {
            const { error: blockError } = await supabase
                .from('blocked_users')
                .insert({
                    blocker_id: currentUser.id,
                    blocked_id: profileId
                })

            if (blockError && blockError.code !== '23505') {
                throw blockError
            }

            navigate('/discovery', { replace: true })
        } catch (err) {
            console.error('Block user error:', err)
            setActionError(
                'We could not block this member. Please try again.'
            )
            setBlocking(false)
        }
    }

    async function handleReportUser(event) {
        event.preventDefault()

        if (!currentUser || !profileId || submittingReport) return

        if (!reportReason) {
            setActionError('Please select a reason for your report.')
            return
        }

        setSubmittingReport(true)
        setActionError('')
        setActionSuccess('')

        try {
            const { error: reportError } = await supabase
                .from('user_reports')
                .insert({
                    reporter_id: currentUser.id,
                    reported_user_id: profileId,
                    reason: reportReason,
                    details: reportDetails.trim() || null
                })

            if (reportError) {
                throw reportError
            }

            setShowReportForm(false)
            setReportReason('')
            setReportDetails('')
            setActionSuccess(
                'Your report has been submitted. Thank you for helping keep VELORA safe.'
            )
        } catch (err) {
            console.error('Report user error:', err)
            setActionError(
                'We could not submit your report. Please try again.'
            )
        } finally {
            setSubmittingReport(false)
        }
    }

    return (
        <>
            <style>{`
                .velora-view-profile {
                    --vp-bg: #F5F0E8;
                    --vp-card: #fffdf9;
                    --vp-text: #252323;
                    --vp-muted: #756d65;
                    --vp-border: #e8dfd3;
                    --vp-accent: #793D4D;
                    --vp-soft: #eee5d9;

                    min-height: 100vh;
                    padding: 35px 7% 65px;
                    background: var(--vp-bg);
                    color: var(--vp-text);
                    font-family: Arial, sans-serif;
                }

                html[data-theme="dark"] .velora-view-profile {
                    --vp-bg: #181617;
                    --vp-card: #292326;
                    --vp-text: #F3ECE8;
                    --vp-muted: #BDB2B0;
                    --vp-border: #403538;
                    --vp-accent: #D49AA8;
                    --vp-soft: #393033;
                }

                .velora-view-profile * {
                    box-sizing: border-box;
                }

                .vp-back {
                    display: inline-block;
                    color: var(--vp-accent);
                    text-decoration: none;
                    font-size: 13px;
                    margin-bottom: 24px;
                }

                .vp-back:hover {
                    text-decoration: underline;
                }

                .vp-container {
                    max-width: 920px;
                    margin: auto;
                }

                .vp-layout {
                    display: grid;
                    grid-template-columns: minmax(0, 0.92fr) minmax(280px, 1fr);
                    gap: 36px;
                    align-items: start;
                }

                .vp-main-photo {
                    width: 100%;
                    aspect-ratio: 4 / 4.8;
                    background: var(--vp-soft);
                    border-radius: 9px;
                    overflow: hidden;
                    cursor: zoom-in;
                }

                .vp-main-photo img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    display: block;
                }

                .vp-photo-placeholder {
                    width: 100%;
                    height: 100%;
                    display: grid;
                    place-items: center;
                    color: var(--vp-accent);
                    font-family: Georgia, serif;
                    font-size: 90px;
                }

                .vp-gallery {
                    display: grid;
                    grid-template-columns: repeat(5, minmax(0, 1fr));
                    gap: 8px;
                    margin-top: 10px;
                }

                .vp-thumbnail {
                    aspect-ratio: 1;
                    padding: 0;
                    border: 2px solid transparent;
                    border-radius: 5px;
                    overflow: hidden;
                    background: var(--vp-soft);
                    cursor: pointer;
                }

                .vp-thumbnail.active {
                    border-color: var(--vp-accent);
                }

                .vp-thumbnail img {
                    width: 100%;
                    height: 100%;
                    display: block;
                    object-fit: cover;
                }

                .vp-details {
                    padding-top: 4px;
                }

                .vp-label {
                    color: var(--vp-accent);
                    font-size: 11px;
                    font-weight: bold;
                    letter-spacing: 3px;
                    margin-bottom: 11px;
                }

                .vp-details h1 {
                    font-family: Georgia, serif;
                    font-size: clamp(32px, 3.4vw, 40px);
                    font-weight: normal;
                    line-height: 1.2;
                    overflow-wrap: anywhere;
                    margin-bottom: 10px;
                }

                .vp-location {
                    color: var(--vp-accent);
                    font-size: 13px;
                    margin-bottom: 22px;
                }

                .vp-divider {
                    height: 1px;
                    background: var(--vp-border);
                    margin: 18px 0;
                }

                .vp-section-title {
                    font-family: Georgia, serif;
                    font-size: 19px;
                    font-weight: normal;
                    margin-bottom: 10px;
                }

                .vp-bio {
                    color: var(--vp-muted);
                    font-size: 13px;
                    line-height: 1.7;
                    white-space: pre-wrap;
                    overflow-wrap: anywhere;
                }

                .vp-empty-bio {
                    color: var(--vp-muted);
                    font-size: 13px;
                    line-height: 1.8;
                }

                .vp-intentions {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 7px;
                }

                .vp-intention {
                    border: 1px solid var(--vp-border);
                    background: var(--vp-card);
                    color: var(--vp-accent);
                    border-radius: 30px;
                    padding: 7px 12px;
                    font-size: 12px;
                }

                .vp-loading,
                .vp-error {
                    min-height: 65vh;
                    display: grid;
                    place-items: center;
                    text-align: center;
                    color: var(--vp-accent);
                }

                .vp-error-content {
                    max-width: 500px;
                }

                .vp-error-content h2 {
                    font-family: Georgia, serif;
                    font-size: 29px;
                    font-weight: normal;
                    margin-bottom: 14px;
                }

                .vp-error-content p {
                    color: var(--vp-muted);
                    font-size: 14px;
                    line-height: 1.8;
                }

                .vp-back-button {
                    display: inline-block;
                    margin-top: 20px;
                    padding: 12px 23px;
                    border-radius: 4px;
                    background: var(--vp-accent);
                    color: white;
                    text-decoration: none;
                    font-size: 13px;
                }

                .vp-actions {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 12px;
                    margin-top: 20px;
                }

                .vp-action-button {
                    padding: 11px 17px;
                    border: 1px solid var(--vp-border);
                    border-radius: 4px;
                    background: var(--vp-card);
                    color: var(--vp-text);
                    font-size: 13px;
                    cursor: pointer;
                }

                .vp-action-button:hover {
                    border-color: var(--vp-accent);
                }

                .vp-action-button.report {
                    color: var(--vp-accent);
                }

                .vp-action-button.block {
                    color: #b34c4c;
                }

                .vp-action-panel {
                    margin-top: 18px;
                    padding: 20px;
                    border: 1px solid var(--vp-border);
                    border-radius: 7px;
                    background: var(--vp-card);
                }

                .vp-action-panel h3 {
                    font-family: Georgia, serif;
                    font-size: 21px;
                    font-weight: normal;
                    margin: 0 0 10px;
                }

                .vp-action-panel p {
                    color: var(--vp-muted);
                    font-size: 13px;
                    line-height: 1.7;
                }

                .vp-report-form label {
                    display: block;
                    margin: 16px 0 8px;
                    color: var(--vp-text);
                    font-size: 13px;
                }

                .vp-report-form select,
                .vp-report-form textarea {
                    display: block;
                    width: 100%;
                    padding: 12px;
                    border: 1px solid var(--vp-border);
                    border-radius: 4px;
                    background: var(--vp-bg);
                    color: var(--vp-text);
                    font: inherit;
                    font-size: 13px;
                }

                .vp-report-form textarea {
                    min-height: 110px;
                    resize: vertical;
                }

                .vp-panel-buttons {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 10px;
                    margin-top: 18px;
                }

                .vp-panel-button {
                    padding: 11px 17px;
                    border: none;
                    border-radius: 4px;
                    background: var(--vp-accent);
                    color: white;
                    font-size: 13px;
                    cursor: pointer;
                }

                .vp-panel-button:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }

                .vp-panel-button.secondary {
                    border: 1px solid var(--vp-border);
                    background: transparent;
                    color: var(--vp-text);
                }

                .vp-action-error {
                    margin-top: 15px;
                    color: #d45b5b;
                    font-size: 13px;
                    line-height: 1.6;
                }

                .vp-action-success {
                    margin-top: 18px;
                    padding: 13px;
                    border: 1px solid var(--vp-border);
                    border-radius: 5px;
                    color: var(--vp-accent);
                    font-size: 13px;
                    line-height: 1.7;
                }

                .vp-lightbox {
                    position: fixed;
                    inset: 0;
                    z-index: 9999;
                    background: rgba(0, 0, 0, 0.94);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 55px 75px;
                }

                .vp-lightbox img {
                    max-width: 100%;
                    max-height: 85vh;
                    object-fit: contain;
                }

                .vp-lightbox-close {
                    position: absolute;
                    top: 20px;
                    right: 25px;
                    background: transparent;
                    border: none;
                    color: white;
                    font-size: 35px;
                    cursor: pointer;
                }

                .vp-lightbox-arrow {
                    position: absolute;
                    top: 50%;
                    transform: translateY(-50%);
                    background: rgba(255,255,255,0.15);
                    border: none;
                    color: white;
                    width: 43px;
                    height: 43px;
                    border-radius: 50%;
                    font-size: 25px;
                    cursor: pointer;
                }

                .vp-lightbox-prev {
                    left: 20px;
                }

                .vp-lightbox-next {
                    right: 20px;
                }

                .vp-lightbox-count {
                    position: absolute;
                    bottom: 20px;
                    color: white;
                    font-size: 13px;
                }

                @media (max-width: 750px) {
                    .velora-view-profile {
                        padding: 25px 18px 50px;
                    }

                    .vp-layout {
                        grid-template-columns: 1fr;
                        gap: 24px;
                    }

                    .vp-main-photo {
                        width: 100%;
                        max-width: 420px;
                        margin: 0 auto;
                        aspect-ratio: 4 / 4.6;
                    }

                    .vp-details h1 {
                        font-size: 34px;
                    }

                    .vp-lightbox {
                        padding: 55px 45px;
                    }

                    .vp-lightbox-prev {
                        left: 5px;
                    }

                    .vp-lightbox-next {
                        right: 5px;
                    }
                }
            `}</style>

            <main className="velora-view-profile">
                <div className="vp-container">
                    <Link to={returnTo} className="vp-back">
                        {backLabel}
                    </Link>

                    {loading && (
                        <div className="vp-loading">
                            Loading profile...
                        </div>
                    )}

                    {!loading && error && (
                        <div className="vp-error">
                            <div className="vp-error-content">
                                <h2>Profile unavailable.</h2>
                                <p>{error}</p>

                                <Link
                                    to={returnTo}
                                    className="vp-back-button"
                                >
                                    {cameFromChat
                                        ? 'Return to Chat'
                                        : cameFromMessages
                                            ? 'Return to Messages'
                                            : 'Return to discovery'}
                                </Link>
                            </div>
                        </div>
                    )}

                    {!loading && !error && profile && (
                        <div className="vp-layout">
                            {/* PHOTO GALLERY */}
                            <section>
                                <div
                                    className="vp-main-photo"
                                    onClick={() => {
                                        if (photos.length > 0) {
                                            setLightboxOpen(true)
                                        }
                                    }}
                                    role="button"
                                    tabIndex={0}
                                    aria-label="View profile photo larger"
                                    onKeyDown={event => {
                                        if (
                                            (event.key === 'Enter' ||
                                                event.key === ' ') &&
                                            photos.length > 0
                                        ) {
                                            event.preventDefault()
                                            setLightboxOpen(true)
                                        }
                                    }}
                                >
                                    {photos.length > 0 ? (
                                        <img
                                            src={photos[selectedPhoto]}
                                            alt={`${profile.display_name}'s profile`}
                                        />
                                    ) : (
                                        <div className="vp-photo-placeholder">
                                            {profile.display_name
                                                ?.charAt(0)
                                                .toUpperCase() || 'V'}
                                        </div>
                                    )}
                                </div>

                                {photos.length > 1 && (
                                    <div className="vp-gallery">
                                        {photos.map((photo, index) => (
                                            <button
                                                key={photo}
                                                type="button"
                                                className={`vp-thumbnail ${selectedPhoto === index ? 'active' : ''}`}
                                                onClick={() =>
                                                    setSelectedPhoto(index)
                                                }
                                                aria-label={`View photo ${index + 1}`}
                                            >
                                                <img
                                                    src={photo}
                                                    alt={`Photo ${index + 1}`}
                                                />
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </section>

                            {/* PROFILE DETAILS */}
                            <section className="vp-details">
                                <div className="vp-label">
                                    GET TO KNOW
                                </div>

                                <h1>{profile.display_name}</h1>

                                {(profile.city || profile.country) && (
                                    <div className="vp-location">
                                        {[profile.city, profile.country]
                                            .filter(Boolean)
                                            .join(', ')}
                                    </div>
                                )}

                                <div className="vp-divider" />

                                <h2 className="vp-section-title">
                                    About
                                </h2>

                                {profile.bio ? (
                                    <p className="vp-bio">
                                        {profile.bio}
                                    </p>
                                ) : (
                                    <p className="vp-empty-bio">
                                        This person hasn't added a bio yet.
                                    </p>
                                )}

                                <div className="vp-divider" />

                                <h2 className="vp-section-title">
                                    Looking for
                                </h2>

                                {profile.connection_intentions?.length > 0 ? (
                                    <div className="vp-intentions">
                                        {profile.connection_intentions.map(
                                            intention => (
                                                <span
                                                    key={intention}
                                                    className="vp-intention"
                                                >
                                                    {intention}
                                                </span>
                                            )
                                        )}
                                    </div>
                                ) : (
                                    <p className="vp-empty-bio">
                                        No connection intentions listed.
                                    </p>
                                )}

                                {/* MEMBER SAFETY ACTIONS */}
                                <div className="vp-divider" />

                                <h2 className="vp-section-title">
                                    Your safety matters
                                </h2>

                                <p className="vp-empty-bio">
                                    If something doesn't feel right, you can
                                    block this member or report their profile.
                                </p>

                                <div className="vp-actions">
                                    <button
                                        type="button"
                                        className="vp-action-button block"
                                        onClick={() => {
                                            setActionError('')
                                            setActionSuccess('')
                                            setShowReportForm(false)
                                            setShowBlockConfirm(current => !current)
                                        }}
                                    >
                                        Block user
                                    </button>

                                    <button
                                        type="button"
                                        className="vp-action-button report"
                                        onClick={() => {
                                            setActionError('')
                                            setActionSuccess('')
                                            setShowBlockConfirm(false)
                                            setShowReportForm(current => !current)
                                        }}
                                    >
                                        Report user
                                    </button>
                                </div>

                                {showBlockConfirm && (
                                    <div className="vp-action-panel">
                                        <h3>Block {profile.display_name}?</h3>

                                        <p>
                                            This member will no longer appear
                                            in your Discovery or Matches.
                                            Neither of you will be able to
                                            access your existing conversation
                                            or send messages to each other.
                                        </p>

                                        <p>
                                            Your existing conversation will
                                            remain stored. You can manage
                                            blocked members later in Settings.
                                        </p>

                                        <div className="vp-panel-buttons">
                                            <button
                                                type="button"
                                                className="vp-panel-button"
                                                onClick={handleBlockUser}
                                                disabled={blocking}
                                            >
                                                {blocking
                                                    ? 'Blocking...'
                                                    : 'Confirm block'}
                                            </button>

                                            <button
                                                type="button"
                                                className="vp-panel-button secondary"
                                                onClick={() => {
                                                    setShowBlockConfirm(false)
                                                    setActionError('')
                                                }}
                                                disabled={blocking}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {showReportForm && (
                                    <form
                                        className="vp-action-panel vp-report-form"
                                        onSubmit={handleReportUser}
                                    >
                                        <h3>Report this profile</h3>

                                        <p>
                                            Tell us why you're reporting this
                                            member. Your report is private.
                                        </p>

                                        <label htmlFor="vp-report-reason">
                                            Reason for reporting
                                        </label>

                                        <select
                                            id="vp-report-reason"
                                            value={reportReason}
                                            onChange={event =>
                                                setReportReason(event.target.value)
                                            }
                                            required
                                        >
                                            <option value="">
                                                Select a reason
                                            </option>
                                            <option value="harassment">
                                                Harassment or bullying
                                            </option>
                                            <option value="fake_profile">
                                                Fake profile or impersonation
                                            </option>
                                            <option value="inappropriate_content">
                                                Inappropriate content
                                            </option>
                                            <option value="scam_or_spam">
                                                Scam or spam
                                            </option>
                                            <option value="underage">
                                                Underage user
                                            </option>
                                            <option value="other">
                                                Something else
                                            </option>
                                        </select>

                                        <label htmlFor="vp-report-details">
                                            Additional details (optional)
                                        </label>

                                        <textarea
                                            id="vp-report-details"
                                            value={reportDetails}
                                            onChange={event =>
                                                setReportDetails(event.target.value)
                                            }
                                            maxLength={1000}
                                            placeholder="Tell us a little more about what happened..."
                                        />

                                        <div className="vp-panel-buttons">
                                            <button
                                                type="submit"
                                                className="vp-panel-button"
                                                disabled={submittingReport}
                                            >
                                                {submittingReport
                                                    ? 'Submitting...'
                                                    : 'Submit report'}
                                            </button>

                                            <button
                                                type="button"
                                                className="vp-panel-button secondary"
                                                onClick={() => {
                                                    setShowReportForm(false)
                                                    setActionError('')
                                                }}
                                                disabled={submittingReport}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {actionError && (
                                    <p className="vp-action-error" role="alert">
                                        {actionError}
                                    </p>
                                )}

                                {actionSuccess && (
                                    <p className="vp-action-success" role="status">
                                        {actionSuccess}
                                    </p>
                                )}
                            </section>
                        </div>
                    )}
                </div>
            </main>

            {/* FULL-SCREEN PHOTO VIEWER */}
            {lightboxOpen && photos.length > 0 && (
                <div
                    className="vp-lightbox"
                    onClick={() => setLightboxOpen(false)}
                    role="presentation"
                >
                    <button
                        type="button"
                        className="vp-lightbox-close"
                        onClick={() => setLightboxOpen(false)}
                        aria-label="Close photo viewer"
                    >
                        ×
                    </button>

                    {photos.length > 1 && (
                        <>
                            <button
                                type="button"
                                className="vp-lightbox-arrow vp-lightbox-prev"
                                onClick={event => {
                                    event.stopPropagation()
                                    showPreviousPhoto()
                                }}
                                aria-label="Previous photo"
                            >
                                ‹
                            </button>

                            <button
                                type="button"
                                className="vp-lightbox-arrow vp-lightbox-next"
                                onClick={event => {
                                    event.stopPropagation()
                                    showNextPhoto()
                                }}
                                aria-label="Next photo"
                            >
                                ›
                            </button>
                        </>
                    )}

                    <img
                        src={photos[selectedPhoto]}
                        alt={`${profile?.display_name}'s photo`}
                        onClick={event => event.stopPropagation()}
                    />

                    <div className="vp-lightbox-count">
                        {selectedPhoto + 1} / {photos.length}
                    </div>
                </div>
            )}
        </>
    )
}

export default ViewProfile
