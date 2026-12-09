import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function Discovery() {
    const [profiles, setProfiles] = useState([])
    const [sentLikes, setSentLikes] = useState([])
    const [passedProfiles, setPassedProfiles] = useState([])
    const [viewerCountry, setViewerCountry] = useState('')
    const [locationFilter, setLocationFilter] = useState('Everyone')
    const [searchQuery, setSearchQuery] = useState('')
    const [activeSection, setActiveSection] = useState('discover')

    const [loading, setLoading] = useState(true)
    const [likesLoading, setLikesLoading] = useState(false)
    const [passedLoading, setPassedLoading] = useState(false)
    const [error, setError] = useState('')
    const [likesError, setLikesError] = useState('')
    const [passedError, setPassedError] = useState('')

    const [swipeLoadingId, setSwipeLoadingId] = useState(null)
    const [unlikeLoadingId, setUnlikeLoadingId] = useState(null)
    const [unpassLoadingId, setUnpassLoadingId] = useState(null)

    const [swipeError, setSwipeError] = useState('')
    const [feedback, setFeedback] = useState('')

    const navigate = useNavigate()

    useEffect(() => {
        let active = true

        async function loadDiscovery() {
            try {
                const {
                    data: { user },
                    error: authError
                } = await supabase.auth.getUser()

                if (authError || !user) {
                    navigate('/login', { replace: true })
                    return
                }

                const { data: viewerProfile, error: viewerError } =
                    await supabase
                        .from('profiles')
                        .select('country')
                        .eq('id', user.id)
                        .maybeSingle()

                if (viewerError) {
                    throw viewerError
                }

                const country = viewerProfile?.country?.trim() || ''

                const { data, error: discoveryError } = await supabase
                    .rpc('get_discovery_profiles')

                if (discoveryError) {
                    throw discoveryError
                }

                const candidates = data || []

                const { data: previousSwipes, error: swipeHistoryError } =
                    await supabase
                        .from('profile_swipes')
                        .select('target_id')
                        .eq('actor_id', user.id)

                if (swipeHistoryError) {
                    throw swipeHistoryError
                }

                const swipedIds = new Set(
                    (previousSwipes || []).map(swipe => swipe.target_id)
                )

                const unseenCandidates = candidates.filter(
                    profile => !swipedIds.has(profile.id)
                )

                if (unseenCandidates.length === 0) {
                    if (active) {
                        setViewerCountry(country)
                        setProfiles([])
                        setLoading(false)
                    }
                    return
                }

                const profileIds = unseenCandidates.map(profile => profile.id)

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

                const profilesWithPhotos = await Promise.all(
                    unseenCandidates.map(async profile => {
                        const photoPath =
                            photoMap[profile.id] ||
                            profile.profile_photo_path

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
                            ...profile,
                            photoUrl
                        }
                    })
                )

                if (active) {
                    setViewerCountry(country)
                    setProfiles(profilesWithPhotos)
                    setLoading(false)
                }
            } catch (err) {
                console.error('Discovery error:', err)

                if (active) {
                    setError(
                        'We could not load profiles right now. Please try again.'
                    )
                    setLoading(false)
                }
            }
        }

        loadDiscovery()

        return () => {
            active = false
        }
    }, [navigate])

    // Load profiles the current user has liked.
    async function loadSentLikes() {
        setLikesLoading(true)
        setLikesError('')

        try {
            const { data, error: likesFetchError } = await supabase
                .rpc('get_my_sent_likes')

            if (likesFetchError) {
                throw likesFetchError
            }

            const likes = data || []

            if (likes.length === 0) {
                setSentLikes([])
                return
            }

            const profileIds = likes.map(profile => profile.profile_id)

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

            const likesWithPhotos = await Promise.all(
                likes.map(async profile => {
                    const photoPath =
                        photoMap[profile.profile_id] ||
                        profile.profile_photo_path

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
                        ...profile,
                        photoUrl
                    }
                })
            )

            setSentLikes(likesWithPhotos)
        } catch (err) {
            console.error('Likes Sent error:', err)

            setLikesError(
                'We could not load your sent likes right now. Please try again.'
            )
        } finally {
            setLikesLoading(false)
        }
    }

    // Process a Like or Pass through the secure database function.
    async function handleSwipe(profile, action) {
        if (swipeLoadingId) return

        setSwipeLoadingId(profile.id)
        setSwipeError('')
        setFeedback('')

        try {
            const { data, error: swipeError } = await supabase.rpc(
                'record_profile_swipe',
                {
                    p_target_id: profile.id,
                    p_action: action
                }
            )

            if (swipeError) {
                throw swipeError
            }

            const result = Array.isArray(data) ? data[0] : data

            setProfiles(current =>
                current.filter(item => item.id !== profile.id)
            )

            if (result?.matched) {
                setFeedback(
                    `It's a match! You and ${profile.display_name} liked each other.`
                )

                // A mutual like is a match, not a pending sent like.
                setSentLikes(current =>
                    current.filter(
                        item => item.profile_id !== profile.id
                    )
                )
            } else if (action === 'like') {
                setFeedback(`You liked ${profile.display_name}.`)

                // Refresh the Likes Sent list from the database.
                await loadSentLikes()
            } else {
                setFeedback(`You passed on ${profile.display_name}.`)
            }
        } catch (err) {
            console.error('Swipe error:', err)

            setSwipeError(
                'We could not save your choice. Please try again.'
            )
        } finally {
            setSwipeLoadingId(null)
        }
    }

    // Withdraw a previously sent like.
    async function handleUnlike(profile) {
        if (unlikeLoadingId) return

        setUnlikeLoadingId(profile.profile_id)
        setLikesError('')
        setFeedback('')

        try {
            const { error: unlikeError } = await supabase.rpc(
                'withdraw_profile_like',
                {
                    p_target_id: profile.profile_id
                }
            )

            if (unlikeError) {
                throw unlikeError
            }

            setSentLikes(current =>
                current.filter(
                    item => item.profile_id !== profile.profile_id
                )
            )

            setFeedback(
                `Your like for ${profile.display_name} has been withdrawn.`
            )
        } catch (err) {
            console.error('Unlike error:', err)

            setLikesError(
                err.message?.includes('already become a match')
                    ? 'This like has already become a match. You cannot unlike it here.'
                    : 'We could not withdraw this like. Please try again.'
            )

            // Refresh in case the person's status changed.
            await loadSentLikes()
        } finally {
            setUnlikeLoadingId(null)
        }
    }

    // Load profiles the current user has passed.
    async function loadPassedProfiles() {
        setPassedLoading(true)
        setPassedError('')

        try {
            const { data, error: passedFetchError } = await supabase
                .rpc('get_my_passed_profiles')

            if (passedFetchError) {
                throw passedFetchError
            }

            const passed = data || []

            if (passed.length === 0) {
                setPassedProfiles([])
                return
            }

            const profileIds = passed.map(profile => profile.profile_id)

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

            const passedWithPhotos = await Promise.all(
                passed.map(async profile => {
                    const photoPath =
                        photoMap[profile.profile_id] ||
                        profile.profile_photo_path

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
                        ...profile,
                        photoUrl
                    }
                })
            )

            setPassedProfiles(passedWithPhotos)
        } catch (err) {
            console.error('Passed Profiles error:', err)

            setPassedError(
                'We could not load your passed profiles right now. Please try again.'
            )
        } finally {
            setPassedLoading(false)
        }
    }

    // Remove a Pass so the profile can appear in Discovery again.
    async function handleUnpass(profile) {
        if (unpassLoadingId) return

        setUnpassLoadingId(profile.profile_id)
        setPassedError('')
        setFeedback('')

        try {
            const { data, error: unpassError } = await supabase.rpc(
                'undo_profile_pass',
                {
                    p_target_id: profile.profile_id
                }
            )

            if (unpassError) {
                throw unpassError
            }

            if (!data) {
                throw new Error('No pass record was found.')
            }

            setPassedProfiles(current =>
                current.filter(item => item.profile_id !== profile.profile_id)
            )

            // Add the restored profile to the current Discovery list immediately.
            setProfiles(current => [
                {
                    id: profile.profile_id,
                    display_name: profile.display_name,
                    gender: profile.gender,
                    bio: profile.bio,
                    country: profile.country,
                    city: profile.city,
                    profile_photo_path: profile.profile_photo_path,
                    photoUrl: profile.photoUrl
                },
                ...current.filter(item => item.id !== profile.profile_id)
            ])

            setFeedback(
                `${profile.display_name} has been restored to Discovery.`
            )
            setActiveSection('discover')
        } catch (err) {
            console.error('Unpass error:', err)

            setPassedError(
                'We could not restore this profile. Please try again.'
            )
        } finally {
            setUnpassLoadingId(null)
        }
    }

    // Open the Passed section and refresh its contents.
    async function openPassedProfiles() {
        setActiveSection('passed')
        setFeedback('')
        setSwipeError('')
        await loadPassedProfiles()
    }

    // Open the Likes Sent section and refresh its contents.
    async function openSentLikes() {
        setActiveSection('likes')
        setFeedback('')
        setSwipeError('')
        await loadSentLikes()
    }

    // Apply the name search and selected location filter.
    const visibleProfiles = profiles.filter(profile => {
        const candidateCountry = profile.country?.trim().toLowerCase()
        const currentCountry = viewerCountry.trim().toLowerCase()
        const query = searchQuery.trim().toLowerCase()

        const matchesName = !query ||
            profile.display_name?.toLowerCase().includes(query)

        if (!matchesName) return false

        if (locationFilter === 'Local') {
            return currentCountry && candidateCountry === currentCountry
        }

        if (locationFilter === 'International') {
            return currentCountry && candidateCountry !== currentCountry
        }

        return true
    })

    return (
        <>
            <style>{`
                .velora-discovery {
                    --discovery-bg: #F5F0E8;
                    --discovery-card: #fffdf9;
                    --discovery-text: #252323;
                    --discovery-muted: #756d65;
                    --discovery-border: #e8dfd3;
                    --discovery-accent: #793D4D;
                    --discovery-soft: #eee5d9;

                    min-height: 100vh;
                    padding: 65px 7% 90px;
                    background: var(--discovery-bg);
                    color: var(--discovery-text);
                    font-family: Arial, sans-serif;
                }

                html[data-theme="dark"] .velora-discovery {
                    --discovery-bg: #181617;
                    --discovery-card: #292326;
                    --discovery-text: #F3ECE8;
                    --discovery-muted: #BDB2B0;
                    --discovery-border: #403538;
                    --discovery-accent: #D49AA8;
                    --discovery-soft: #393033;
                }

                .velora-discovery * {
                    box-sizing: border-box;
                }

                .discovery-top {
                    max-width: 1200px;
                    margin: 0 auto 35px;
                }

                .discovery-back {
                    display: inline-block;
                    color: var(--discovery-accent);
                    text-decoration: none;
                    font-size: 13px;
                    margin-bottom: 35px;
                }

                .discovery-back:hover {
                    text-decoration: underline;
                }

                .discovery-label {
                    color: var(--discovery-accent);
                    font-size: 11px;
                    font-weight: bold;
                    letter-spacing: 3px;
                    margin-bottom: 16px;
                }

                .discovery-top h1 {
                    font-family: Georgia, serif;
                    font-size: clamp(38px, 5vw, 58px);
                    font-weight: normal;
                    margin-bottom: 15px;
                }

                .discovery-description {
                    max-width: 600px;
                    color: var(--discovery-muted);
                    font-size: 15px;
                    line-height: 1.8;
                }

                .discovery-sections {
                    max-width: 1200px;
                    margin: 0 auto 30px;
                    display: flex;
                    flex-wrap: wrap;
                    gap: 10px;
                    border-bottom: 1px solid var(--discovery-border);
                    padding-bottom: 18px;
                }

                .discovery-section-button {
                    padding: 12px 22px;
                    border: 1px solid var(--discovery-border);
                    border-radius: 30px;
                    background: var(--discovery-card);
                    color: var(--discovery-muted);
                    font-size: 13px;
                    cursor: pointer;
                    transition: 0.2s;
                }

                .discovery-section-button:hover {
                    border-color: var(--discovery-accent);
                    color: var(--discovery-accent);
                }

                .discovery-section-button.active {
                    background: var(--discovery-accent);
                    border-color: var(--discovery-accent);
                    color: white;
                }

                .discovery-search {
                    max-width: 1200px;
                    margin: 0 auto 18px;
                }

                .discovery-search input {
                    width: 100%;
                    min-height: 50px;
                    padding: 14px 18px;
                    border: 1px solid var(--discovery-border);
                    border-radius: 6px;
                    background: var(--discovery-card);
                    color: var(--discovery-text);
                    font: inherit;
                    font-size: 14px;
                    outline: none;
                    transition: border-color 0.2s, box-shadow 0.2s;
                }

                .discovery-search input::placeholder {
                    color: var(--discovery-muted);
                    opacity: 0.85;
                }

                .discovery-search input:focus {
                    border-color: var(--discovery-accent);
                    box-shadow: 0 0 0 3px rgba(121, 61, 77, 0.12);
                }

                .discovery-filters {
                    max-width: 1200px;
                    margin: 0 auto 30px;
                    display: flex;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 10px;
                }

                .discovery-filter-label {
                    color: var(--discovery-muted);
                    font-size: 13px;
                    margin-right: 5px;
                }

                .discovery-filter-button {
                    padding: 11px 20px;
                    border: 1px solid var(--discovery-border);
                    border-radius: 30px;
                    background: var(--discovery-card);
                    color: var(--discovery-muted);
                    font-size: 13px;
                    cursor: pointer;
                    transition: 0.2s;
                }

                .discovery-filter-button:hover {
                    border-color: var(--discovery-accent);
                    color: var(--discovery-accent);
                }

                .discovery-filter-button.active {
                    background: var(--discovery-accent);
                    border-color: var(--discovery-accent);
                    color: white;
                }

                .discovery-grid {
                    max-width: 1200px;
                    margin: auto;
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 25px;
                }

                .discovery-card {
                    background: var(--discovery-card);
                    border: 1px solid var(--discovery-border);
                    border-radius: 8px;
                    overflow: hidden;
                    color: var(--discovery-text);
                    display: flex;
                    flex-direction: column;
                    transition: transform 0.2s, border-color 0.2s;
                }

                .discovery-card:hover {
                    transform: translateY(-4px);
                    border-color: var(--discovery-accent);
                }

                .discovery-card-link {
                    display: block;
                    color: inherit;
                    text-decoration: none;
                }

                .discovery-card-link:focus-visible {
                    outline: 3px solid var(--discovery-accent);
                    outline-offset: -3px;
                }

                .discovery-photo {
                    width: 100%;
                    aspect-ratio: 4 / 5;
                    background: var(--discovery-soft);
                    display: grid;
                    place-items: center;
                    overflow: hidden;
                }

                .discovery-photo img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .discovery-photo-placeholder {
                    color: var(--discovery-accent);
                    font-family: Georgia, serif;
                    font-size: 55px;
                }

                .discovery-card-content {
                    padding: 22px 22px 10px;
                }

                .discovery-card-content h2 {
                    font-family: Georgia, serif;
                    font-size: 23px;
                    font-weight: normal;
                    margin-bottom: 10px;
                }

                .discovery-location {
                    color: var(--discovery-accent);
                    font-size: 12px;
                    margin-bottom: 15px;
                }

                .discovery-bio {
                    color: var(--discovery-muted);
                    font-size: 13px;
                    line-height: 1.8;
                    overflow-wrap: anywhere;
                    white-space: pre-wrap;
                }

                .discovery-actions {
                    display: flex;
                    gap: 12px;
                    padding: 15px 22px 22px;
                    margin-top: auto;
                }

                .discovery-action-button {
                    flex: 1;
                    min-height: 45px;
                    border-radius: 5px;
                    font-size: 14px;
                    font-weight: bold;
                    cursor: pointer;
                    transition: 0.2s;
                }

                .discovery-action-button:disabled {
                    opacity: 0.55;
                    cursor: not-allowed;
                }

                .discovery-pass {
                    background: transparent;
                    border: 1px solid var(--discovery-border);
                    color: var(--discovery-muted);
                }

                .discovery-pass:hover:not(:disabled) {
                    border-color: #a94b55;
                    color: #a94b55;
                }

                .discovery-like {
                    background: var(--discovery-accent);
                    border: 1px solid var(--discovery-accent);
                    color: white;
                }

                .discovery-like:hover:not(:disabled) {
                    filter: brightness(1.1);
                }

                .discovery-unlike {
                    background: transparent;
                    border: 1px solid var(--discovery-accent);
                    color: var(--discovery-accent);
                    width: calc(100% - 44px);
                    min-height: 45px;
                    margin: 5px 22px 22px;
                    border-radius: 5px;
                    font-size: 14px;
                    font-weight: bold;
                    cursor: pointer;
                    transition: 0.2s;
                }

                .discovery-unlike:hover:not(:disabled) {
                    background: var(--discovery-accent);
                    color: white;
                }

                .discovery-unlike:disabled {
                    opacity: 0.55;
                    cursor: not-allowed;
                }

                .discovery-feedback {
                    max-width: 1200px;
                    margin: 0 auto 20px;
                    padding: 14px 18px;
                    border: 1px solid var(--discovery-border);
                    border-radius: 5px;
                    background: var(--discovery-card);
                    color: var(--discovery-accent);
                    font-size: 14px;
                    line-height: 1.6;
                }

                .discovery-feedback.error {
                    color: #c35b5b;
                }

                .discovery-message {
                    max-width: 550px;
                    margin: 70px auto;
                    text-align: center;
                }

                .discovery-message h2 {
                    font-family: Georgia, serif;
                    font-size: 29px;
                    font-weight: normal;
                    margin-bottom: 14px;
                }

                .discovery-message p {
                    color: var(--discovery-muted);
                    font-size: 14px;
                    line-height: 1.8;
                }

                .discovery-retry {
                    margin-top: 20px;
                    padding: 12px 25px;
                    background: var(--discovery-accent);
                    border: none;
                    border-radius: 4px;
                    color: white;
                    cursor: pointer;
                }

                .discovery-loading {
                    min-height: 45vh;
                    display: grid;
                    place-items: center;
                    color: var(--discovery-accent);
                }

                @media (max-width: 900px) {
                    .discovery-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                }

                @media (max-width: 600px) {
                    .velora-discovery {
                        padding: 45px 20px 70px;
                    }

                    .discovery-grid {
                        grid-template-columns: 1fr;
                        gap: 20px;
                    }

                    .discovery-photo {
                        aspect-ratio: 4 / 4.5;
                    }

                    .discovery-filters {
                        gap: 8px;
                    }

                    .discovery-filter-label {
                        width: 100%;
                        margin-bottom: 3px;
                    }

                    .discovery-filter-button {
                        padding: 10px 15px;
                    }

                    .discovery-section-button {
                        padding: 11px 17px;
                    }
                }
            `}</style>

            <main className="velora-discovery">
                <div className="discovery-top">
                    <Link to="/dashboard" className="discovery-back">
                        ← Back to dashboard
                    </Link>

                    <div className="discovery-label">
                        FIND YOUR CONNECTION
                    </div>

                    <h1>
                        {activeSection === 'discover'
                            ? 'Discover people.'
                            : activeSection === 'likes'
                                ? 'Likes sent.'
                                : 'Passed profiles.'}
                    </h1>

                    <p className="discovery-description">
                        {activeSection === 'discover'
                            ? 'Explore new people, discover shared possibilities and see where a connection could lead.'
                            : activeSection === 'likes'
                                ? 'Keep track of the people you have liked. You can withdraw a like before it becomes a match.'
                                : 'Review profiles you have passed on and restore anyone you would like to see in Discovery again.'}
                    </p>
                </div>

                {!loading && !error && (
                    <div className="discovery-sections">
                        <button
                            type="button"
                            className={`discovery-section-button ${activeSection === 'discover' ? 'active' : ''
                                }`}
                            onClick={() => {
                                setActiveSection('discover')
                                setFeedback('')
                                setSwipeError('')
                            }}
                        >
                            Discover
                        </button>

                        <button
                            type="button"
                            className={`discovery-section-button ${activeSection === 'likes' ? 'active' : ''
                                }`}
                            onClick={openSentLikes}
                        >
                            Likes Sent
                        </button>

                        <button
                            type="button"
                            className={`discovery-section-button ${activeSection === 'passed' ? 'active' : ''
                                }`}
                            onClick={openPassedProfiles}
                        >
                            Passed
                        </button>
                    </div>
                )}

                {feedback && (
                    <div className="discovery-feedback" role="status">
                        {feedback}
                    </div>
                )}

                {swipeError && (
                    <div className="discovery-feedback error" role="alert">
                        {swipeError}
                    </div>
                )}

                {activeSection === 'discover' && !loading && !error && (
                    <div className="discovery-search">
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={event => setSearchQuery(event.target.value)}
                            placeholder="Search people by name..."
                            aria-label="Search people by name"
                        />
                    </div>
                )}

                {activeSection === 'discover' && !loading && !error && (
                    <div className="discovery-filters">
                        <span className="discovery-filter-label">
                            Explore:
                        </span>

                        {['Everyone', 'Local', 'International'].map(filter => (
                            <button
                                key={filter}
                                type="button"
                                className={`discovery-filter-button ${locationFilter === filter ? 'active' : ''
                                    }`}
                                onClick={() => setLocationFilter(filter)}
                            >
                                {filter}
                            </button>
                        ))}
                    </div>
                )}

                {loading && (
                    <div className="discovery-loading">
                        Finding people for you...
                    </div>
                )}

                {!loading && error && (
                    <div className="discovery-message">
                        <h2>Something went wrong.</h2>
                        <p>{error}</p>

                        <button
                            type="button"
                            className="discovery-retry"
                            onClick={() => window.location.reload()}
                        >
                            Try again
                        </button>
                    </div>
                )}

                {!loading && !error && activeSection === 'discover' && (
                    <>
                        {profiles.length === 0 && (
                            <div className="discovery-message">
                                <h2>
                                    Your next connection may be just around the corner.
                                </h2>

                                <p>
                                    You've viewed everyone currently available.
                                    Check back later as more people join VELORA.
                                </p>
                            </div>
                        )}

                        {profiles.length > 0 &&
                            visibleProfiles.length === 0 && (
                                <div className="discovery-message">
                                    <h2>
                                        {searchQuery.trim()
                                            ? 'No people found.'
                                            : locationFilter === 'Local'
                                                ? 'No local profiles yet.'
                                                : 'No international profiles yet.'}
                                    </h2>

                                    <p>
                                        {searchQuery.trim()
                                            ? 'Try another name or check your spelling.'
                                            : 'There are no matching profiles in this category right now. Try another filter or check back later.'}
                                    </p>
                                </div>
                            )}

                        {visibleProfiles.length > 0 && (
                            <section className="discovery-grid">
                                {visibleProfiles.map(profile => (
                                    <article
                                        className="discovery-card"
                                        key={profile.id}
                                    >
                                        <Link
                                            to={`/profile/${profile.id}`}
                                            className="discovery-card-link"
                                            aria-label={`View ${profile.display_name}'s profile`}
                                        >
                                            <div className="discovery-photo">
                                                {profile.photoUrl ? (
                                                    <img
                                                        src={profile.photoUrl}
                                                        alt={`${profile.display_name}'s profile`}
                                                    />
                                                ) : (
                                                    <div className="discovery-photo-placeholder">
                                                        {profile.display_name
                                                            ?.charAt(0)
                                                            .toUpperCase() || 'V'}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="discovery-card-content">
                                                <h2>{profile.display_name}</h2>

                                                <div className="discovery-location">
                                                    {[profile.city, profile.country]
                                                        .filter(Boolean)
                                                        .join(', ')}
                                                </div>

                                                {profile.bio && (
                                                    <p className="discovery-bio">
                                                        {profile.bio}
                                                    </p>
                                                )}
                                            </div>
                                        </Link>

                                        <div className="discovery-actions">
                                            <button
                                                type="button"
                                                className="discovery-action-button discovery-pass"
                                                disabled={swipeLoadingId !== null}
                                                onClick={() =>
                                                    handleSwipe(profile, 'pass')
                                                }
                                            >
                                                {swipeLoadingId === profile.id
                                                    ? 'Saving...'
                                                    : '✕ Pass'}
                                            </button>

                                            <button
                                                type="button"
                                                className="discovery-action-button discovery-like"
                                                disabled={swipeLoadingId !== null}
                                                onClick={() =>
                                                    handleSwipe(profile, 'like')
                                                }
                                            >
                                                {swipeLoadingId === profile.id
                                                    ? 'Saving...'
                                                    : '♥ Like'}
                                            </button>
                                        </div>
                                    </article>
                                ))}
                            </section>
                        )}
                    </>
                )}

                {!loading && !error && activeSection === 'likes' && (
                    <>
                        {likesLoading && (
                            <div className="discovery-loading">
                                Loading your sent likes...
                            </div>
                        )}

                        {!likesLoading && likesError && (
                            <div className="discovery-message">
                                <h2>Something went wrong.</h2>
                                <p>{likesError}</p>

                                <button
                                    type="button"
                                    className="discovery-retry"
                                    onClick={loadSentLikes}
                                >
                                    Try again
                                </button>
                            </div>
                        )}

                        {!likesLoading &&
                            !likesError &&
                            sentLikes.length === 0 && (
                                <div className="discovery-message">
                                    <h2>No pending likes yet.</h2>

                                    <p>
                                        People you like will appear here until
                                        they like you back or you withdraw your
                                        like.
                                    </p>
                                </div>
                            )}

                        {!likesLoading &&
                            !likesError &&
                            sentLikes.length > 0 && (
                                <section className="discovery-grid">
                                    {sentLikes.map(profile => (
                                        <article
                                            className="discovery-card"
                                            key={profile.profile_id}
                                        >
                                            <Link
                                                to={`/profile/${profile.profile_id}`}
                                                className="discovery-card-link"
                                                aria-label={`View ${profile.display_name}'s profile`}
                                            >
                                                <div className="discovery-photo">
                                                    {profile.photoUrl ? (
                                                        <img
                                                            src={profile.photoUrl}
                                                            alt={`${profile.display_name}'s profile`}
                                                        />
                                                    ) : (
                                                        <div className="discovery-photo-placeholder">
                                                            {profile.display_name
                                                                ?.charAt(0)
                                                                .toUpperCase() || 'V'}
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="discovery-card-content">
                                                    <h2>{profile.display_name}</h2>

                                                    <div className="discovery-location">
                                                        {[profile.city, profile.country]
                                                            .filter(Boolean)
                                                            .join(', ')}
                                                    </div>

                                                    {profile.bio && (
                                                        <p className="discovery-bio">
                                                            {profile.bio}
                                                        </p>
                                                    )}
                                                </div>
                                            </Link>

                                            <button
                                                type="button"
                                                className="discovery-unlike"
                                                disabled={unlikeLoadingId !== null}
                                                onClick={() => handleUnlike(profile)}
                                            >
                                                {unlikeLoadingId === profile.profile_id
                                                    ? 'Withdrawing...'
                                                    : '♥ Unlike'}
                                            </button>
                                        </article>
                                    ))}
                                </section>
                            )}
                    </>
                )}

                {!loading && !error && activeSection === 'passed' && (
                    <>
                        {passedLoading && (
                            <div className="discovery-loading">
                                Loading your passed profiles...
                            </div>
                        )}

                        {!passedLoading && passedError && (
                            <div className="discovery-message">
                                <h2>Something went wrong.</h2>
                                <p>{passedError}</p>

                                <button
                                    type="button"
                                    className="discovery-retry"
                                    onClick={loadPassedProfiles}
                                >
                                    Try again
                                </button>
                            </div>
                        )}

                        {!passedLoading &&
                            !passedError &&
                            passedProfiles.length === 0 && (
                                <div className="discovery-message">
                                    <h2>No passed profiles.</h2>
                                    <p>
                                        Profiles you pass on will appear here.
                                        You can restore them whenever you change your mind.
                                    </p>
                                </div>
                            )}

                        {!passedLoading &&
                            !passedError &&
                            passedProfiles.length > 0 && (
                                <section className="discovery-grid">
                                    {passedProfiles.map(profile => (
                                        <article
                                            className="discovery-card"
                                            key={profile.profile_id}
                                        >
                                            <Link
                                                to={`/profile/${profile.profile_id}`}
                                                className="discovery-card-link"
                                                aria-label={`View ${profile.display_name}'s profile`}
                                            >
                                                <div className="discovery-photo">
                                                    {profile.photoUrl ? (
                                                        <img
                                                            src={profile.photoUrl}
                                                            alt={`${profile.display_name}'s profile`}
                                                        />
                                                    ) : (
                                                        <div className="discovery-photo-placeholder">
                                                            {profile.display_name
                                                                ?.charAt(0)
                                                                .toUpperCase() || 'V'}
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="discovery-card-content">
                                                    <h2>{profile.display_name}</h2>

                                                    <div className="discovery-location">
                                                        {[profile.city, profile.country]
                                                            .filter(Boolean)
                                                            .join(', ')}
                                                    </div>

                                                    {profile.bio && (
                                                        <p className="discovery-bio">
                                                            {profile.bio}
                                                        </p>
                                                    )}
                                                </div>
                                            </Link>

                                            <button
                                                type="button"
                                                className="discovery-unlike"
                                                disabled={unpassLoadingId !== null}
                                                onClick={() => handleUnpass(profile)}
                                            >
                                                {unpassLoadingId === profile.profile_id
                                                    ? 'Restoring...'
                                                    : '↶ Unpass'}
                                            </button>
                                        </article>
                                    ))}
                                </section>
                            )}
                    </>
                )}
            </main>
        </>
    )
}

export default Discovery