
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'

const ALLOWED_MEDIA_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'video/x-matroska'
]

const ALLOWED_AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg']

const MAX_MEDIA_SIZE = 50 * 1024 * 1024
const MAX_VOICE_SIZE = 15 * 1024 * 1024
const MAX_VOICE_DURATION = 300
const LONG_PRESS_DURATION = 450

async function fetchConversationMessages(matchId) {
    const pageSize = 500
    const allMessages = []
    let offset = 0

    while (true) {
        const { data, error } = await supabase
            .from('messages')
            .select(`
                id, sender_id, body, created_at, delivered_at,
                message_kind, media_path, media_type, media_name,
                media_size, voice_duration_seconds, edited_at, deleted_at,
                is_view_once, view_once_opened_at, view_once_expires_at
            `)
            .eq('match_id', matchId)
            .order('created_at', { ascending: true })
            .range(offset, offset + pageSize - 1)

        if (error) throw error

        const page = data || []
        allMessages.push(...page)

        if (page.length < pageSize) break
        offset += pageSize
    }

    return allMessages
}

async function addSignedMediaUrls(items) {
    return Promise.all(items.map(async item => {
        if (!item.media_path || item.is_view_once) return { ...item, media_url: null }

        const { data, error } = await supabase.storage
            .from('chat-media')
            .createSignedUrl(item.media_path, 3600)

        if (error) {
            console.error('Media URL error:', error)
            return { ...item, media_url: null }
        }

        return { ...item, media_url: data?.signedUrl || null }
    }))
}

function formatDuration(seconds) {
    const safeSeconds = Math.max(0, Math.floor(Number(seconds) || 0))
    const minutes = Math.floor(safeSeconds / 60)
    const remainingSeconds = safeSeconds % 60
    return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
}

function VoiceNotePlayer({ src, duration, own }) {
    const audioRef = useRef(null)
    const [playing, setPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [actualDuration, setActualDuration] = useState(
        Number(duration) || 0
    )

    useEffect(() => {
        setPlaying(false)
        setCurrentTime(0)
    }, [src])

    async function togglePlayback() {
        const audio = audioRef.current
        if (!audio) return

        if (audio.paused) {
            try {
                await audio.play()
            } catch (error) {
                console.error('Voice playback error:', error)
            }
        } else {
            audio.pause()
        }
    }

    function seek(event) {
        const audio = audioRef.current
        if (!audio) return

        const nextTime = Number(event.target.value)
        audio.currentTime = nextTime
        setCurrentTime(nextTime)
    }

    return (
        <div className={`voice-player ${own ? 'voice-player-own' : ''}`}>
            <audio
                ref={audioRef}
                src={src || undefined}
                preload="metadata"
                onLoadedMetadata={event => {
                    const length = event.currentTarget.duration
                    if (Number.isFinite(length)) setActualDuration(length)
                }}
                onTimeUpdate={event => {
                    setCurrentTime(event.currentTarget.currentTime)
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => {
                    setPlaying(false)
                    setCurrentTime(0)
                }}
            />

            <button
                type="button"
                className="voice-player-button"
                onClick={togglePlayback}
                disabled={!src}
                aria-label={playing ? 'Pause voice note' : 'Play voice note'}
                title={playing ? 'Pause' : 'Play'}
            >
                {playing ? (
                    <svg viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="5" width="4" height="14" rx="1" />
                        <rect x="14" y="5" width="4" height="14" rx="1" />
                    </svg>
                ) : (
                    <svg viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5.5v13l11-6.5z" />
                    </svg>
                )}
            </button>

            <div className="voice-player-track">
                <div className="voice-player-wave">
                    {Array.from({ length: 25 }, (_, index) => (
                        <span
                            key={index}
                            className={
                                actualDuration > 0 &&
                                    index / 25 <= currentTime / actualDuration
                                    ? 'played'
                                    : ''
                            }
                            style={{
                                height: `${7 + ((index * 13 + 5) % 15)}px`
                            }}
                        />
                    ))}
                </div>

                <input
                    type="range"
                    min="0"
                    max={actualDuration || 1}
                    step="0.1"
                    value={Math.min(currentTime, actualDuration || 0)}
                    onChange={seek}
                    aria-label="Voice note progress"
                    disabled={!src || !actualDuration}
                />

                <div className="voice-player-time">
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(actualDuration || duration)}</span>
                </div>
            </div>
        </div>
    )
}

function Chat() {
    const { matchId } = useParams()
    const navigate = useNavigate()

    const [user, setUser] = useState(null)
    const [isPremium, setIsPremium] = useState(false)
    const [partnerName, setPartnerName] = useState('Your connection')
    const [partnerProfileId, setPartnerProfileId] = useState(null)
    const [partnerPhotoUrl, setPartnerPhotoUrl] = useState('')
    const [partnerRecording, setPartnerRecording] = useState(false)
    const [messages, setMessages] = useState([])
    const [readReceipts, setReadReceipts] = useState({})
    const [message, setMessage] = useState('')
    const [loading, setLoading] = useState(true)
    const [sending, setSending] = useState(false)
    const [error, setError] = useState('')

    const [messageSearch, setMessageSearch] = useState('')
    const [showMessageSearch, setShowMessageSearch] = useState(false)
    const [activeSearchIndex, setActiveSearchIndex] = useState(0)

    const [selectedFile, setSelectedFile] = useState(null)
    const [uploading, setUploading] = useState(false)
    const [selectedPreviewUrl, setSelectedPreviewUrl] = useState('')
    const [cameraOpen, setCameraOpen] = useState(false)
    const [cameraFacing, setCameraFacing] = useState('user')
    const [cameraMode, setCameraMode] = useState('photo')
    const [cameraStream, setCameraStream] = useState(null)
    const [cameraRecording, setCameraRecording] = useState(false)
    const [cameraSeconds, setCameraSeconds] = useState(0)
    const [sendAsViewOnce, setSendAsViewOnce] = useState(false)
    const [openingViewOnceId, setOpeningViewOnceId] = useState(null)

    const [viewingMedia, setViewingMedia] = useState(null)
    const [viewerControlsVisible, setViewerControlsVisible] = useState(true)
    const [videoPlaying, setVideoPlaying] = useState(false)
    const [videoTime, setVideoTime] = useState(0)
    const [videoDuration, setVideoDuration] = useState(0)

    const [editingMessageId, setEditingMessageId] = useState(null)
    const [editingBody, setEditingBody] = useState('')
    const [savingEdit, setSavingEdit] = useState(false)

    const [activeMessageMenuId, setActiveMessageMenuId] = useState(null)

    const [isRecording, setIsRecording] = useState(false)
    const [recordingSeconds, setRecordingSeconds] = useState(0)
    const [voiceSending, setVoiceSending] = useState(false)

    const messageSearchInputRef = useRef(null)
    const fileInputRef = useRef(null)
    const cameraVideoRef = useRef(null)
    const cameraStreamRef = useRef(null)
    const cameraRecorderRef = useRef(null)
    const cameraChunksRef = useRef([])
    const cameraTimerRef = useRef(null)
    const cameraDiscardRef = useRef(false)
    const longPressTimerRef = useRef(null)
    const mediaRecorderRef = useRef(null)
    const mediaStreamRef = useRef(null)
    const audioChunksRef = useRef([])
    const recordingStartedAtRef = useRef(null)
    const cancelRecordingRef = useRef(false)
    const sendAfterStopRef = useRef(false)
    const presenceChannelRef = useRef(null)
    const viewerVideoRef = useRef(null)
    const viewOnceObjectUrlRef = useRef(null)

    const ownMessages = messages.filter(item => item.sender_id === user?.id)

    // Free users share two text messages and voice notes per conversation.
    const sentTextCount = ownMessages.filter(item =>
        (item.message_kind || 'text') === 'text' ||
        item.message_kind === 'voice'
    ).length

    // Free users get one photo OR video per conversation.
    const sentMediaCount = ownMessages.filter(
        item => item.message_kind === 'media'
    ).length

    const textLimitReached = !isPremium && sentTextCount >= 2
    const mediaLimitReached = !isPremium && sentMediaCount >= 1

    function updateRecordingPresence(recording) {
        const channel = presenceChannelRef.current
        if (!channel || !user?.id) return

        channel.track({
            user_id: user.id,
            recording: Boolean(recording),
            updated_at: new Date().toISOString()
        }).catch(error => {
            console.error('Recording presence update error:', error)
        })
    }

    useEffect(() => {
        if (!cameraOpen || !cameraStream || !cameraVideoRef.current) return
        cameraVideoRef.current.srcObject = cameraStream
        cameraVideoRef.current.play().catch(() => { })
    }, [cameraOpen, cameraStream])

    useEffect(() => {
        if (!selectedFile) {
            setSelectedPreviewUrl('')
            return
        }

        const url = URL.createObjectURL(selectedFile)
        setSelectedPreviewUrl(url)

        return () => URL.revokeObjectURL(url)
    }, [selectedFile])

    useEffect(() => {
        return () => {
            if (longPressTimerRef.current) {
                clearTimeout(longPressTimerRef.current)
            }

            if (mediaStreamRef.current) {
                mediaStreamRef.current.getTracks().forEach(track => track.stop())
            }

            if (cameraTimerRef.current) clearInterval(cameraTimerRef.current)
            if (cameraStreamRef.current) {
                cameraStreamRef.current.getTracks().forEach(track => track.stop())
                cameraStreamRef.current = null
            }
            if (cameraRecorderRef.current && cameraRecorderRef.current.state !== 'inactive') {
                cameraDiscardRef.current = true
                cameraRecorderRef.current.stop()
            }

            if (
                mediaRecorderRef.current &&
                mediaRecorderRef.current.state !== 'inactive'
            ) {
                mediaRecorderRef.current.stop()
            }

            if (viewOnceObjectUrlRef.current) {
                URL.revokeObjectURL(viewOnceObjectUrlRef.current)
                viewOnceObjectUrlRef.current = null
            }

            if (presenceChannelRef.current) {
                presenceChannelRef.current.untrack()
                supabase.removeChannel(presenceChannelRef.current)
                presenceChannelRef.current = null
            }
        }
    }, [])

    useEffect(() => {
        if (!isRecording) return

        const interval = setInterval(() => {
            if (!recordingStartedAtRef.current) return

            const elapsed = Math.floor(
                (Date.now() - recordingStartedAtRef.current) / 1000
            )

            setRecordingSeconds(Math.min(elapsed, MAX_VOICE_DURATION))

            if (elapsed >= MAX_VOICE_DURATION) {
                sendAfterStopRef.current = true
                setVoiceSending(true)
                stopVoiceRecording()
            }
        }, 500)

        return () => clearInterval(interval)
    }, [isRecording])

    useEffect(() => {
        if (!viewingMedia) return

        function handleKeyDown(event) {
            if (event.key === 'Escape') closeMediaViewer()
        }

        document.addEventListener('keydown', handleKeyDown)
        document.body.style.overflow = 'hidden'

        return () => {
            document.removeEventListener('keydown', handleKeyDown)
            document.body.style.overflow = ''
        }
    }, [viewingMedia])

    function startMessageHold(messageId) {
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current)
        }

        longPressTimerRef.current = setTimeout(() => {
            setActiveMessageMenuId(messageId)
        }, LONG_PRESS_DURATION)
    }

    function cancelMessageHold() {
        if (longPressTimerRef.current) {
            clearTimeout(longPressTimerRef.current)
            longPressTimerRef.current = null
        }
    }

    function handleMessageContextMenu(event, messageId) {
        event.preventDefault()
        cancelMessageHold()
        setActiveMessageMenuId(messageId)
    }

    function openMediaViewer(item) {
        setViewingMedia(item)
        setViewerControlsVisible(true)
        setVideoPlaying(false)
        setVideoTime(0)
        setVideoDuration(0)
    }

    async function openViewOnceMedia(item) {
        if (!item?.is_view_once || item.sender_id === user?.id) return
        if (item.view_once_opened_at) {
            setError('This View Once media has already been opened.')
            return
        }

        if (
            !item.view_once_expires_at ||
            new Date(item.view_once_expires_at).getTime() <= Date.now()
        ) {
            setError('This View Once media has expired.')
            return
        }

        if (openingViewOnceId) return

        setOpeningViewOnceId(item.id)
        setError('')

        try {
            const { data, error: invokeError } = await supabase.functions.invoke(
                'view-once-media',
                {
                    body: { message_id: item.id },
                    responseType: 'blob'
                }
            )

            if (invokeError) {
                let message = 'This View Once media could not be opened.'
                try {
                    const details = await invokeError.context?.json?.()
                    if (details?.error) message = details.error
                } catch {
                    // Keep the safe fallback message.
                }
                throw new Error(message)
            }

            if (!(data instanceof Blob) || data.size === 0) {
                throw new Error('The media could not be loaded.')
            }

            const mediaBlob = new Blob([data], { type: item.media_type })
            const objectUrl = URL.createObjectURL(mediaBlob)
            viewOnceObjectUrlRef.current = objectUrl

            setMessages(previous => previous.map(messageItem =>
                messageItem.id === item.id
                    ? { ...messageItem, view_once_opened_at: new Date().toISOString() }
                    : messageItem
            ))

            setViewingMedia({
                ...item,
                media_url: objectUrl,
                is_view_once: true
            })
            setViewerControlsVisible(true)
            setVideoPlaying(false)
            setVideoTime(0)
            setVideoDuration(0)
        } catch (err) {
            console.error('View Once opening error:', err)
            setError(err.message || 'This View Once media could not be opened.')
        } finally {
            setOpeningViewOnceId(null)
        }
    }

    function closeMediaViewer() {
        if (viewerVideoRef.current) {
            viewerVideoRef.current.pause()
        }

        if (viewOnceObjectUrlRef.current) {
            URL.revokeObjectURL(viewOnceObjectUrlRef.current)
            viewOnceObjectUrlRef.current = null
        }

        setViewingMedia(null)
        setViewerControlsVisible(true)
        setVideoPlaying(false)
        setVideoTime(0)
        setVideoDuration(0)
    }

    function toggleViewerControls() {
        setViewerControlsVisible(previous => !previous)
    }

    async function toggleVideoPlayback() {
        const video = viewerVideoRef.current
        if (!video) return

        if (video.paused) {
            try {
                await video.play()
                setVideoPlaying(true)
            } catch (err) {
                console.error('Video playback error:', err)
            }
        } else {
            video.pause()
            setVideoPlaying(false)
        }
    }

    function seekVideo(event) {
        const video = viewerVideoRef.current
        if (!video || !videoDuration) return

        const nextTime = Number(event.target.value)
        video.currentTime = nextTime
        setVideoTime(nextTime)
    }

    function stopVoiceRecording() {
        const recorder = mediaRecorderRef.current
        if (recorder && recorder.state !== 'inactive') {
            recorder.stop()
        }
    }

    async function uploadAndSendVoice(blob, mimeType, duration) {
        setVoiceSending(true)
        setError('')
        let uploadedPath = null

        try {
            if (textLimitReached) {
                throw new Error('You have used your free text and voice message allowance in this conversation.')
            }

            if (!blob.size) {
                throw new Error('The recording was empty. Please try again.')
            }

            if (blob.size > MAX_VOICE_SIZE) {
                throw new Error('Voice notes must be no larger than 15 MB.')
            }

            const extension =
                mimeType === 'audio/mp4'
                    ? 'm4a'
                    : mimeType === 'audio/ogg'
                        ? 'ogg'
                        : 'webm'

            const safeName = `voice-note-${crypto.randomUUID()}.${extension}`
            uploadedPath = `${matchId}/${user.id}/${safeName}`

            const { error: uploadError } = await supabase.storage
                .from('chat-media')
                .upload(uploadedPath, blob, {
                    contentType: mimeType,
                    upsert: false
                })

            if (uploadError) throw uploadError

            const { error: sendError } = await supabase.rpc(
                'send_match_voice_message',
                {
                    p_match_id: matchId,
                    p_voice_path: uploadedPath,
                    p_voice_type: mimeType,
                    p_voice_name: safeName,
                    p_voice_size: blob.size,
                    p_duration_seconds: duration
                }
            )

            if (sendError) throw sendError

            await refreshMessages()
        } catch (err) {
            console.error('Voice note sending error:', err)

            if (uploadedPath) {
                const { error: cleanupError } = await supabase.storage
                    .from('chat-media')
                    .remove([uploadedPath])

                if (cleanupError) {
                    console.error('Voice note cleanup error:', cleanupError)
                }
            }

            setError(err.message || 'Your voice note could not be sent. Please try again.')
        } finally {
            setVoiceSending(false)
        }
    }

    async function startVoiceRecording() {
        if (
            isRecording || voiceSending ||
            sending || uploading || selectedFile
        ) return

        if (textLimitReached) {
            setError('You have used your free text and voice message allowance in this conversation.')
            return
        }

        if (
            !navigator.mediaDevices?.getUserMedia ||
            !window.MediaRecorder
        ) {
            setError('Voice recording is not supported by this browser. Try an updated version of Safari, Chrome or Firefox.')
            return
        }

        setError('')
        let stream = null

        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            mediaStreamRef.current = stream

            const supportedType = ALLOWED_AUDIO_TYPES.find(type =>
                MediaRecorder.isTypeSupported(type)
            )

            const recorder = supportedType
                ? new MediaRecorder(stream, { mimeType: supportedType })
                : new MediaRecorder(stream)

            const actualType = (
                recorder.mimeType || supportedType || 'audio/webm'
            ).split(';')[0].toLowerCase()

            if (!ALLOWED_AUDIO_TYPES.includes(actualType)) {
                throw new Error('Your browser selected an unsupported recording format. Please try another browser.')
            }

            audioChunksRef.current = []
            cancelRecordingRef.current = false
            sendAfterStopRef.current = false
            recordingStartedAtRef.current = Date.now()

            recorder.ondataavailable = event => {
                if (event.data?.size > 0) {
                    audioChunksRef.current.push(event.data)
                }
            }

            recorder.onerror = event => {
                console.error('Voice recording error:', event.error)
                setError('Something went wrong while recording your voice note.')
                cancelRecordingRef.current = true
                sendAfterStopRef.current = false
                stopVoiceRecording()
            }

            recorder.onstop = async () => {
                const duration = Math.max(1, Math.min(
                    MAX_VOICE_DURATION,
                    Math.round((Date.now() - recordingStartedAtRef.current) / 1000)
                ))

                stream.getTracks().forEach(track => track.stop())
                mediaStreamRef.current = null
                mediaRecorderRef.current = null

                setIsRecording(false)
                setRecordingSeconds(duration)
                updateRecordingPresence(false)

                const shouldCancel = cancelRecordingRef.current
                const shouldSend = sendAfterStopRef.current

                cancelRecordingRef.current = false
                sendAfterStopRef.current = false

                const blob = new Blob(audioChunksRef.current, { type: actualType })
                audioChunksRef.current = []

                if (shouldCancel) {
                    setVoiceSending(false)
                    return
                }

                if (!shouldSend) {
                    setVoiceSending(false)
                    return
                }

                if (!blob.size) {
                    setVoiceSending(false)
                    setError('The recording was empty. Please try again.')
                    return
                }

                await uploadAndSendVoice(blob, actualType, duration)
            }

            mediaRecorderRef.current = recorder
            recorder.start(250)

            setRecordingSeconds(0)
            setIsRecording(true)
            updateRecordingPresence(true)
        } catch (err) {
            console.error('Could not start voice recording:', err)

            if (stream) stream.getTracks().forEach(track => track.stop())

            mediaStreamRef.current = null
            mediaRecorderRef.current = null
            setIsRecording(false)
            setVoiceSending(false)
            updateRecordingPresence(false)

            setError(err.message || 'Microphone access was not available. Please allow microphone access and try again.')
        }
    }

    function cancelVoiceRecording() {
        if (!isRecording) return

        cancelRecordingRef.current = true
        sendAfterStopRef.current = false
        setVoiceSending(false)
        updateRecordingPresence(false)
        stopVoiceRecording()
    }

    function sendRecordingNow() {
        if (!isRecording || voiceSending) return

        sendAfterStopRef.current = true
        setVoiceSending(true)
        updateRecordingPresence(false)
        stopVoiceRecording()
    }

    useEffect(() => {
        let active = true
        let channel = null
        let presenceChannel = null
        let conversationIsReady = false
        let visibilityHandler = null
        let receiptRefreshInterval = null

        async function loadConversation() {
            try {
                const {
                    data: { user: currentUser },
                    error: authError
                } = await supabase.auth.getUser()

                if (authError || !currentUser) {
                    navigate('/login', { replace: true })
                    return
                }

                if (!active) return
                setUser(currentUser)

                const { data: premiumStatus, error: premiumError } =
                    await supabase.rpc('has_active_premium')

                if (premiumError) {
                    console.error('Premium status check error:', premiumError)
                    setIsPremium(false)
                } else {
                    setIsPremium(Boolean(premiumStatus))
                }

                const { data: myMatches, error: matchError } =
                    await supabase.rpc('get_my_matches')

                if (matchError) throw matchError

                const currentMatch = (myMatches || []).find(
                    item => item.match_id === matchId
                )

                if (!currentMatch) {
                    throw new Error('This conversation is not available.')
                }

                if (!active) return
                setPartnerName(currentMatch.display_name || 'Your connection')
                setPartnerProfileId(currentMatch.profile_id || null)

                // Load the other person's primary profile photo for the chat header.
                setPartnerPhotoUrl('')
                if (currentMatch.profile_id) {
                    try {
                        const { data: profilePhotos, error: profilePhotosError } =
                            await supabase
                                .from('profile_photos')
                                .select('storage_path, display_order')
                                .eq('profile_id', currentMatch.profile_id)
                                .order('display_order', { ascending: true })
                                .limit(1)

                        if (profilePhotosError) throw profilePhotosError

                        const photoPath =
                            profilePhotos?.[0]?.storage_path ||
                            currentMatch.profile_photo_path ||
                            ''

                        if (photoPath) {
                            const { data: signedPhoto, error: signedPhotoError } =
                                await supabase.storage
                                    .from('profile-photos')
                                    .createSignedUrl(photoPath, 3600)

                            if (signedPhotoError) throw signedPhotoError
                            if (active) {
                                setPartnerPhotoUrl(signedPhoto?.signedUrl || '')
                            }
                        }
                    } catch (photoError) {
                        console.error('Chat header profile photo error:', photoError)
                    }
                }

                if (!active) return

                // Presence is private to this conversation.
                presenceChannel = supabase
                    .channel(`chat-presence-${matchId}`, {
                        config: {
                            presence: { key: currentUser.id }
                        }
                    })
                    .on('presence', { event: 'sync' }, () => {
                        if (!active) return

                        const state = presenceChannel.presenceState()
                        const otherUsers = Object.values(state).flat()
                        const someoneRecording = otherUsers.some(meta =>
                            meta.user_id !== currentUser.id &&
                            meta.recording === true
                        )

                        setPartnerRecording(someoneRecording)
                    })
                    .on('presence', { event: 'join' }, () => {
                        if (!active) return

                        const state = presenceChannel.presenceState()
                        const otherUsers = Object.values(state).flat()
                        setPartnerRecording(otherUsers.some(meta =>
                            meta.user_id !== currentUser.id &&
                            meta.recording === true
                        ))
                    })
                    .on('presence', { event: 'leave' }, () => {
                        if (!active) return

                        const state = presenceChannel.presenceState()
                        const otherUsers = Object.values(state).flat()
                        setPartnerRecording(otherUsers.some(meta =>
                            meta.user_id !== currentUser.id &&
                            meta.recording === true
                        ))
                    })

                presenceChannelRef.current = presenceChannel

                presenceChannel.subscribe(async status => {
                    if (!active) return

                    if (status === 'SUBSCRIBED') {
                        await presenceChannel.track({
                            user_id: currentUser.id,
                            recording: false,
                            updated_at: new Date().toISOString()
                        })
                    }
                })

                const { error: unreadError } = await supabase.rpc(
                    'clear_conversation_unread',
                    { p_match_id: matchId }
                )

                if (unreadError) {
                    console.error('Unread marker clearing error:', unreadError)
                }

                if (!active) return
                window.dispatchEvent(new Event('velora-unread-counts-updated'))

                async function refreshReadReceipts() {
                    if (!active) return

                    const { data, error: receiptError } = await supabase.rpc(
                        'get_message_read_receipts',
                        { p_match_id: matchId }
                    )

                    if (receiptError) {
                        console.error('Read receipt retrieval error:', receiptError)
                        return
                    }

                    if (!active) return

                    const receiptMap = {}
                    for (const receipt of data || []) {
                        receiptMap[receipt.message_id] = receipt.read_at
                    }

                    setReadReceipts(receiptMap)
                }

                async function markMessagesRead() {
                    if (
                        !active ||
                        !conversationIsReady ||
                        document.visibilityState !== 'visible'
                    ) return

                    const { error: readError } = await supabase.rpc(
                        'mark_messages_read',
                        { p_match_id: matchId }
                    )

                    if (readError) {
                        console.error('Message read receipt error:', readError)
                        return
                    }

                    await refreshReadReceipts()
                }

                async function markConversationRead() {
                    if (
                        !active ||
                        !conversationIsReady ||
                        document.visibilityState !== 'visible'
                    ) return

                    const { error: readError } = await supabase.rpc(
                        'mark_conversation_read',
                        { p_match_id: matchId }
                    )

                    if (readError) {
                        console.error('Read status update error:', readError)
                        return
                    }

                    window.dispatchEvent(new Event('velora-unread-counts-updated'))
                }

                channel = supabase
                    .channel(`chat-${matchId}`)
                    .on(
                        'postgres_changes',
                        {
                            event: '*',
                            schema: 'public',
                            table: 'messages',
                            filter: `match_id=eq.${matchId}`
                        },
                        async payload => {
                            if (!active) return

                            if (payload.eventType === 'DELETE') {
                                setMessages(previous =>
                                    previous.filter(item => item.id !== payload.old.id)
                                )
                                return
                            }

                            const updatedMessage = payload.new
                            if (!updatedMessage?.id) return

                            const [enrichedMessage] = await addSignedMediaUrls([updatedMessage])
                            if (!active) return

                            setMessages(previous => {
                                const existingIndex = previous.findIndex(
                                    item => item.id === enrichedMessage.id
                                )

                                let updatedMessages

                                if (existingIndex >= 0) {
                                    updatedMessages = [...previous]
                                    updatedMessages[existingIndex] = {
                                        ...updatedMessages[existingIndex],
                                        ...enrichedMessage
                                    }
                                } else {
                                    updatedMessages = [...previous, enrichedMessage]
                                }

                                return updatedMessages.sort(
                                    (a, b) => new Date(a.created_at) - new Date(b.created_at)
                                )
                            })

                            if (
                                payload.eventType === 'INSERT' &&
                                updatedMessage.sender_id !== currentUser.id
                            ) {
                                const { error: deliveryError } = await supabase.rpc(
                                    'mark_messages_delivered',
                                    { p_match_id: matchId }
                                )

                                if (deliveryError) {
                                    console.error('Delivery update error:', deliveryError)
                                }

                                await markConversationRead()
                                await markMessagesRead()
                            }
                        }
                    )
                    .subscribe()

                const existingMessages = await fetchConversationMessages(matchId)
                if (!active) return

                setMessages(await addSignedMediaUrls(existingMessages))
                setError('')

                const { error: deliveryError } = await supabase.rpc(
                    'mark_messages_delivered',
                    { p_match_id: matchId }
                )

                if (deliveryError) {
                    console.error('Delivery update error:', deliveryError)
                } else {
                    const refreshedMessages = await fetchConversationMessages(matchId)

                    if (active) {
                        setMessages(await addSignedMediaUrls(refreshedMessages))
                    }
                }

                if (!active) return
                conversationIsReady = true

                visibilityHandler = () => {
                    if (document.visibilityState === 'visible') {
                        markConversationRead()
                        markMessagesRead()
                        refreshReadReceipts()
                    }
                }

                document.addEventListener('visibilitychange', visibilityHandler)

                await markConversationRead()
                await markMessagesRead()

                receiptRefreshInterval = setInterval(() => {
                    if (document.visibilityState === 'visible') {
                        refreshReadReceipts()
                    }
                }, 8000)
            } catch (err) {
                console.error('Conversation error:', err)

                if (active) {
                    setError(err.message || 'We could not load this conversation.')
                }
            } finally {
                if (active) setLoading(false)
            }
        }

        loadConversation()

        return () => {
            active = false
            conversationIsReady = false

            if (visibilityHandler) {
                document.removeEventListener('visibilitychange', visibilityHandler)
            }

            if (receiptRefreshInterval) clearInterval(receiptRefreshInterval)
            if (channel) supabase.removeChannel(channel)

            if (presenceChannel) {
                presenceChannel.untrack()
                supabase.removeChannel(presenceChannel)
            }

            if (presenceChannelRef.current === presenceChannel) {
                presenceChannelRef.current = null
            }
        }
    }, [matchId, navigate])

    async function refreshMessages() {
        const refreshed = await fetchConversationMessages(matchId)
        const enriched = await addSignedMediaUrls(refreshed)
        setMessages(enriched)
    }

    async function handleSend(event) {
        event.preventDefault()

        // The same send button sends the recording immediately.
        if (isRecording) {
            sendRecordingNow()
            return
        }

        if (sending || uploading || voiceSending) return

        if (selectedFile) {
            if (mediaLimitReached) {
                setError('You have already used your free media message in this conversation.')
                return
            }

            setUploading(true)
            setError('')
            let uploadedPath = null

            try {
                const safeName = selectedFile.name
                    .replace(/[^a-zA-Z0-9._-]/g, '_')
                    .slice(-100)

                const uniqueName = `${crypto.randomUUID()}-${safeName}`
                uploadedPath = `${matchId}/${user.id}/${uniqueName}`

                const { error: uploadError } = await supabase.storage
                    .from('chat-media')
                    .upload(uploadedPath, selectedFile, {
                        contentType: selectedFile.type,
                        upsert: false
                    })

                if (uploadError) throw uploadError

                const { error: sendError } = await supabase.rpc(
                    'send_match_media_message',
                    {
                        p_match_id: matchId,
                        p_body: message.trim(),
                        p_media_path: uploadedPath,
                        p_media_type: selectedFile.type,
                        p_media_name: selectedFile.name,
                        p_media_size: selectedFile.size,
                        p_is_view_once: sendAsViewOnce
                    }
                )

                if (sendError) throw sendError

                setSelectedFile(null)
                setSendAsViewOnce(false)
                setMessage('')
                await refreshMessages()
            } catch (err) {
                console.error('Media sending error:', err)

                if (uploadedPath) {
                    const { error: cleanupError } = await supabase.storage
                        .from('chat-media')
                        .remove([uploadedPath])

                    if (cleanupError) {
                        console.error('Uploaded media cleanup error:', cleanupError)
                    }
                }

                setError(err.message || 'Your media could not be sent. Please try again.')
            } finally {
                setUploading(false)
            }

            return
        }

        const cleanMessage = message.trim()
        if (!cleanMessage || textLimitReached) return

        setSending(true)
        setError('')

        try {
            const { error: sendError } = await supabase.rpc(
                'send_match_message',
                {
                    p_match_id: matchId,
                    p_body: cleanMessage
                }
            )

            if (sendError) throw sendError

            setMessage('')
            await refreshMessages()
        } catch (err) {
            console.error('Message sending error:', err)
            setError(err.message || 'Your message could not be sent. Please try again.')
        } finally {
            setSending(false)
        }
    }

    function handleFileSelection(event) {
        const file = event.target.files?.[0]
        event.target.value = ''

        if (!file) return
        setError('')

        if (!ALLOWED_MEDIA_TYPES.includes(file.type)) {
            setError('Unsupported file. Choose a JPG, PNG, WebP, MP4, WebM, MOV or MKV file.')
            return
        }

        if (file.size > MAX_MEDIA_SIZE) {
            setError('Your file must be no larger than 50 MB.')
            return
        }

        if (file.size <= 0) {
            setError('This file is empty.')
            return
        }

        if (mediaLimitReached) {
            setError('You have already used your free media message in this conversation.')
            return
        }

        setSelectedFile(file)
    }

    async function startCamera(facing = cameraFacing) {
        if (!navigator.mediaDevices?.getUserMedia) {
            setError('Camera access is not supported in this browser. Use a recent version of Safari, Chrome or Firefox.')
            return
        }
        if (mediaLimitReached || uploading || voiceSending || isRecording) return

        try {
            setError('')
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: facing },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                },
                audio: true
            })
            cameraStreamRef.current = stream
            setCameraStream(stream)
            setCameraFacing(facing)
            setCameraOpen(true)
        } catch (err) {
            console.error('Camera access error:', err)
            setError(err.name === 'NotAllowedError'
                ? 'Allow camera and microphone access in your browser to use the camera.'
                : 'The camera could not be opened. Check that it is available and try again.')
        }
    }

    function stopCameraStream() {
        if (cameraStreamRef.current) {
            cameraStreamRef.current.getTracks().forEach(track => track.stop())
            cameraStreamRef.current = null
        }
        setCameraStream(null)
    }

    function closeCamera() {
        cameraDiscardRef.current = true
        if (cameraRecorderRef.current && cameraRecorderRef.current.state !== 'inactive') {
            cameraRecorderRef.current.stop()
        }
        if (cameraTimerRef.current) {
            clearInterval(cameraTimerRef.current)
            cameraTimerRef.current = null
        }
        setCameraRecording(false)
        setCameraSeconds(0)
        setCameraOpen(false)
        stopCameraStream()
    }

    async function switchCamera() {
        if (cameraRecording) return
        const nextFacing = cameraFacing === 'user' ? 'environment' : 'user'
        stopCameraStream()
        await startCamera(nextFacing)
    }

    function captureCameraPhoto() {
        const video = cameraVideoRef.current
        if (!video || !video.videoWidth || !video.videoHeight) {
            setError('The camera is not ready yet. Try again in a moment.')
            return
        }

        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const context = canvas.getContext('2d')
        if (!context) {
            setError('The photo could not be captured. Please try again.')
            return
        }

        if (cameraFacing === 'user') {
            context.translate(canvas.width, 0)
            context.scale(-1, 1)
        }
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        canvas.toBlob(blob => {
            if (!blob) {
                setError('The photo could not be captured. Please try again.')
                return
            }
            const file = new File([blob], `kaytow-photo-${Date.now()}.jpg`, { type: 'image/jpeg' })
            setSelectedFile(file)
            setSendAsViewOnce(false)
            setCameraOpen(false)
            stopCameraStream()
        }, 'image/jpeg', 0.92)
    }

    function startCameraVideoRecording() {
        const stream = cameraStreamRef.current
        if (!stream || typeof MediaRecorder === 'undefined') {
            setError('Video recording is not supported by this browser.')
            return
        }
        if (cameraRecording) return

        const preferredTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
        const mimeType = preferredTypes.find(type => MediaRecorder.isTypeSupported?.(type)) || ''

        try {
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
            cameraRecorderRef.current = recorder
            cameraChunksRef.current = []
            cameraDiscardRef.current = false
            recorder.ondataavailable = event => {
                if (event.data?.size) cameraChunksRef.current.push(event.data)
            }
            recorder.onerror = event => {
                console.error('Camera video recording error:', event.error)
                setError('The video could not be recorded. Please try again.')
                closeCamera()
            }
            recorder.onstop = () => {
                if (cameraTimerRef.current) {
                    clearInterval(cameraTimerRef.current)
                    cameraTimerRef.current = null
                }
                const chunks = cameraChunksRef.current
                cameraChunksRef.current = []
                const recordedType = recorder.mimeType || mimeType || 'video/webm'
                const type = recordedType.startsWith('video/mp4') ? 'video/mp4' : 'video/webm'
                const blob = new Blob(chunks, { type: recordedType })
                const discard = cameraDiscardRef.current
                cameraRecorderRef.current = null
                setCameraRecording(false)
                setCameraSeconds(0)
                setCameraOpen(false)
                stopCameraStream()

                if (discard) return
                if (!blob.size) {
                    setError('The video recording was empty. Please try again.')
                    return
                }
                if (blob.size > MAX_MEDIA_SIZE) {
                    setError('This video is larger than 50 MB. Please record a shorter video.')
                    return
                }
                const extension = type.includes('mp4') ? 'mp4' : 'webm'
                const file = new File([blob], `kaytow-video-${Date.now()}.${extension}`, { type })
                setSelectedFile(file)
                setSendAsViewOnce(false)
            }

            recorder.start(250)
            setCameraRecording(true)
            setCameraSeconds(0)
            cameraTimerRef.current = setInterval(() => {
                setCameraSeconds(previous => {
                    if (previous + 1 >= 60) {
                        if (cameraRecorderRef.current?.state === 'recording') cameraRecorderRef.current.stop()
                        return 60
                    }
                    return previous + 1
                })
            }, 1000)
        } catch (err) {
            console.error('Could not start camera video recording:', err)
            setError('The video recording could not be started. Please try again.')
        }
    }

    function stopCameraVideoRecording() {
        if (cameraRecorderRef.current?.state === 'recording') {
            cameraRecorderRef.current.stop()
        }
    }

    async function saveMedia(item) {
        if (item?.is_view_once) {
            setError('View Once media cannot be saved from KAYTOW.')
            return
        }

        if (!item?.media_url) {
            setError('This media is currently unavailable.')
            return
        }

        try {
            const response = await fetch(item.media_url)
            if (!response.ok) throw new Error('Could not download this file.')

            const blob = await response.blob()
            const objectUrl = URL.createObjectURL(blob)
            const link = document.createElement('a')

            link.href = objectUrl
            link.download = item.media_name || 'kaytow-media'
            document.body.appendChild(link)
            link.click()
            link.remove()

            setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
        } catch (err) {
            console.error('Media download error:', err)
            setError('We could not save this file. Try opening it and saving it from your browser.')
        }
    }

    async function editMessage(item) {
        if (!editingBody.trim() || savingEdit) return

        setSavingEdit(true)
        setError('')

        try {
            const { error: editError } = await supabase.rpc(
                'edit_chat_message',
                {
                    p_message_id: item.id,
                    p_new_body: editingBody.trim()
                }
            )

            if (editError) throw editError

            setEditingMessageId(null)
            setEditingBody('')
            setActiveMessageMenuId(null)
            await refreshMessages()
        } catch (err) {
            console.error('Message edit error:', err)
            setError(err.message || 'This message could not be edited.')
        } finally {
            setSavingEdit(false)
        }
    }

    async function deleteMessage(item, deleteForEveryone) {
        const confirmation = deleteForEveryone
            ? 'Delete this message for everyone? This cannot be undone.'
            : 'Remove this message from your chat?'

        if (!window.confirm(confirmation)) return
        setError('')

        try {
            const { data: mediaPath, error: deleteError } = await supabase.rpc(
                'delete_chat_message',
                {
                    p_message_id: item.id,
                    p_delete_for_everyone: deleteForEveryone
                }
            )

            if (deleteError) throw deleteError
            setActiveMessageMenuId(null)

            if (!deleteForEveryone) {
                setMessages(previous =>
                    previous.filter(messageItem => messageItem.id !== item.id)
                )
                return
            }

            if (mediaPath) {
                const { error: storageError } = await supabase.storage
                    .from('chat-media')
                    .remove([mediaPath])

                if (storageError) {
                    console.error('Media removal error:', storageError)
                    setError('The message was deleted, but its media file could not be removed. Please contact support.')
                }
            }

            await refreshMessages()
        } catch (err) {
            console.error('Message deletion error:', err)
            setError(err.message || 'This message could not be deleted.')
        }
    }

    const messageSearchResults = useMemo(() => {
        const query = messageSearch.trim().toLowerCase()
        if (!query) return []

        return messages.filter(item =>
            !item.deleted_at &&
            (item.body || '').toLowerCase().includes(query)
        )
    }, [messages, messageSearch])

    useEffect(() => {
        if (showMessageSearch) messageSearchInputRef.current?.focus()
    }, [showMessageSearch])

    useEffect(() => {
        if (!messageSearchResults.length) return

        const selectedMessage = messageSearchResults[
            Math.min(activeSearchIndex, messageSearchResults.length - 1)
        ]

        if (!selectedMessage) return

        document.getElementById(`chat-message-${selectedMessage.id}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, [messageSearchResults, activeSearchIndex])

    function changeMessageSearch(value) {
        setMessageSearch(value)
        setActiveSearchIndex(0)
    }

    function toggleMessageSearch() {
        if (showMessageSearch) {
            setShowMessageSearch(false)
            setMessageSearch('')
            setActiveSearchIndex(0)
        } else {
            setShowMessageSearch(true)
        }
    }

    function moveSearchResult(direction) {
        if (!messageSearchResults.length) return

        setActiveSearchIndex(previous =>
            (previous + direction + messageSearchResults.length) %
            messageSearchResults.length
        )
    }

    function startEditing(item) {
        setEditingMessageId(item.id)
        setEditingBody(item.body || '')
        setActiveMessageMenuId(null)
    }

    function cancelEditing() {
        setEditingMessageId(null)
        setEditingBody('')
    }

    return (
        <>
            <style>{`
                .velora-chat {
                    --chat-bg: #F5F0E8;
                    --chat-card: #fffdf9;
                    --chat-text: #252323;
                    --chat-muted: #756d65;
                    --chat-border: #e8dfd3;
                    --chat-accent: #793D4D;
                    --chat-own: #793D4D;
                    --chat-own-text: #ffffff;
                    --chat-other: #eee5d9;
                    min-height: 100vh;
                    padding: 45px 20px 70px;
                    background: var(--chat-bg);
                    color: var(--chat-text);
                    font-family: Arial, sans-serif;
                }

                html[data-theme="dark"] .velora-chat {
                    --chat-bg: #181617;
                    --chat-card: #292326;
                    --chat-text: #F3ECE8;
                    --chat-muted: #BDB2B0;
                    --chat-border: #403538;
                    --chat-accent: #D49AA8;
                    --chat-own: #793D4D;
                    --chat-own-text: #ffffff;
                    --chat-other: #393033;
                }

                .velora-chat * { box-sizing: border-box; }

                .chat-container {
                    max-width: 760px;
                    margin: 0 auto;
                    background: var(--chat-card);
                    border: 1px solid var(--chat-border);
                    border-radius: 10px;
                    overflow: hidden;
                }

                .chat-header {
                    padding: 20px 24px;
                    border-bottom: 1px solid var(--chat-border);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 15px;
                }

                .chat-header-content { min-width: 0; }

                .chat-partner-heading {
                    display: flex;
                    align-items: center;
                    gap: 11px;
                    margin-top: 9px;
                    min-width: 0;
                }

                .chat-partner-photo-link {
                    display: block;
                    width: 44px;
                    height: 44px;
                    flex: 0 0 44px;
                    overflow: hidden;
                    border-radius: 50%;
                    border: 1px solid var(--chat-border);
                    background: var(--chat-other);
                }

                .chat-partner-photo-link img {
                    display: block;
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                }

                .chat-partner-photo-placeholder {
                    display: flex;
                    width: 100%;
                    height: 100%;
                    align-items: center;
                    justify-content: center;
                    color: var(--chat-muted);
                    font-family: Georgia, serif;
                    font-size: 19px;
                }

                .chat-partner-heading h1 {
                    font-family: Georgia, serif;
                    font-weight: normal;
                    font-size: 23px;
                    margin-top: 8px;
                    margin-bottom: 0;
                }

                .chat-back {
                    color: var(--chat-accent);
                    text-decoration: none;
                    font-size: 13px;
                }

                .chat-subtitle {
                    color: var(--chat-muted);
                    font-size: 12px;
                    margin-top: 5px;
                }

                .chat-partner-recording {
                    display: inline-flex;
                    align-items: center;
                    gap: 7px;
                    margin-top: 7px;
                    color: #c44b4b;
                    font-size: 11px;
                    font-weight: 600;
                }

                .chat-header-actions {
                    display: flex;
                    align-items: center;
                    flex-shrink: 0;
                    align-self: stretch;
                }

                .chat-header-divider {
                    width: 1px;
                    background: var(--chat-border);
                    margin: 2px 18px;
                }

                .chat-search-toggle {
                    width: 36px;
                    height: 36px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border: none;
                    border-radius: 50%;
                    background: transparent;
                    color: var(--chat-muted);
                    cursor: pointer;
                }

                .chat-search-toggle:hover {
                    color: var(--chat-accent);
                    background: var(--chat-bg);
                }

                .chat-search-toggle svg {
                    width: 19px;
                    height: 19px;
                }

                .chat-search {
                    padding: 14px 24px;
                    border-bottom: 1px solid var(--chat-border);
                    background: var(--chat-card);
                }

                .chat-search-input {
                    width: 100%;
                    padding: 11px 14px;
                    border: 1px solid var(--chat-border);
                    border-radius: 7px;
                    background: var(--chat-bg);
                    color: var(--chat-text);
                    font-size: 13px;
                    outline: none;
                }

                .chat-search-input:focus { border-color: var(--chat-accent); }

                .chat-search-results {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 10px;
                    margin-top: 10px;
                    color: var(--chat-muted);
                    font-size: 11px;
                }

                .chat-search-actions { display: flex; gap: 7px; }

                .chat-search-actions button {
                    padding: 6px 10px;
                    border: 1px solid var(--chat-border);
                    border-radius: 5px;
                    background: var(--chat-card);
                    color: var(--chat-text);
                    cursor: pointer;
                    font-size: 11px;
                }

                .chat-messages {
                    min-height: 380px;
                    max-height: 550px;
                    overflow-y: auto;
                    padding: 22px 24px;
                    display: flex;
                    flex-direction: column;
                    gap: 11px;
                }

                .chat-message {
                    position: relative;
                    max-width: 78%;
                    padding: 10px 13px;
                    border-radius: 13px;
                    font-size: 14px;
                    line-height: 1.5;
                    overflow-wrap: anywhere;
                    user-select: text;
                    -webkit-user-select: text;
                }

                .chat-message.own {
                    align-self: flex-end;
                    background: var(--chat-own);
                    color: var(--chat-own-text);
                    border-bottom-right-radius: 4px;
                }

                .chat-message.other {
                    align-self: flex-start;
                    background: var(--chat-other);
                    color: var(--chat-text);
                    border-bottom-left-radius: 4px;
                }

                .chat-message.search-highlight {
                    outline: 2px solid var(--chat-accent);
                    outline-offset: 3px;
                }

                .chat-message.has-media { padding: 8px 9px; }

                .chat-time {
                    display: block;
                    margin-top: 5px;
                    font-size: 10px;
                    opacity: .7;
                }

                .chat-status {
                    display: block;
                    margin-top: 2px;
                    font-size: 10px;
                    text-align: right;
                    opacity: .85;
                }

                .chat-empty {
                    margin: auto;
                    text-align: center;
                    color: var(--chat-muted);
                    font-size: 14px;
                    line-height: 1.8;
                }

                .chat-compose {
                    padding: 15px 20px;
                    border-top: 1px solid var(--chat-border);
                }

                .chat-limit-notice {
                    color: var(--chat-muted);
                    font-size: 11px;
                    margin-bottom: 9px;
                }

                .chat-form {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }

                .chat-input {
                    flex: 1;
                    min-width: 0;
                    padding: 12px 14px;
                    border: 1px solid var(--chat-border);
                    border-radius: 22px;
                    background: var(--chat-bg);
                    color: var(--chat-text);
                    font-size: 14px;
                    outline: none;
                }

                .chat-input:focus { border-color: var(--chat-accent); }

                .chat-send {
                    width: 43px;
                    height: 43px;
                    flex-shrink: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border: none;
                    border-radius: 50%;
                    background: var(--chat-accent);
                    color: #E0C49C;
                    cursor: pointer;
                    transition: transform .15s ease, opacity .15s ease;
                }

                .chat-send:hover:not(:disabled) {
                    transform: scale(1.05);
                }

                .chat-send:disabled {
                    opacity: .45;
                    cursor: not-allowed;
                }

                .chat-send svg {
                    width: 19px;
                    height: 19px;
                }

                .chat-attach-button,
                .chat-voice-button,
                .chat-camera-button,
                .chat-discard-button {
                    width: 41px;
                    height: 41px;
                    flex-shrink: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border: 1px solid var(--chat-border);
                    border-radius: 50%;
                    background: var(--chat-bg);
                    color: var(--chat-muted);
                    cursor: pointer;
                }

                .chat-attach-button:hover,
                .chat-voice-button:hover,
                .chat-camera-button:hover {
                    color: var(--chat-accent);
                    border-color: var(--chat-accent);
                }

                .chat-attach-button:disabled,
                .chat-voice-button:disabled,
                .chat-camera-button:disabled {
                    opacity: .4;
                    cursor: not-allowed;
                }

                .chat-attach-button svg,
                .chat-voice-button svg,
                .chat-camera-button svg,
                .chat-discard-button svg {
                    width: 19px;
                    height: 19px;
                }

                .chat-voice-button.recording {
                    color: #c44b4b;
                    border-color: #c44b4b;
                    background: rgba(196,75,75,.08);
                }

                .chat-discard-button {
                    color: #c44b4b;
                    border-color: rgba(196,75,75,.3);
                }

                .chat-discard-button:hover {
                    background: rgba(196,75,75,.1);
                }

                .chat-camera-overlay {
                    position: fixed;
                    inset: 0;
                    z-index: 10000;
                    display: flex;
                    flex-direction: column;
                    background: #090909;
                    color: #fff;
                }
                .chat-camera-top {
                    min-height: 62px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 12px 18px;
                    background: rgba(0,0,0,.45);
                }
                .chat-camera-top button,
                .chat-camera-switch {
                    width: 42px;
                    height: 42px;
                    display: grid;
                    place-items: center;
                    border: 1px solid rgba(255,255,255,.25);
                    border-radius: 50%;
                    background: rgba(255,255,255,.12);
                    color: #fff;
                    cursor: pointer;
                }
                .chat-camera-top button:disabled { opacity: .35; cursor: not-allowed; }
                .chat-camera-stage {
                    position: relative;
                    flex: 1;
                    min-height: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    background: #090909;
                }
                .chat-camera-stage video {
                    width: 100%;
                    height: 100%;
                    max-height: 100%;
                    object-fit: contain;
                    transform: none;
                }
                .chat-camera-stage video.front-camera { transform: scaleX(-1); }
                .chat-camera-bottom {
                    padding: 17px 20px max(24px, env(safe-area-inset-bottom));
                    background: rgba(0,0,0,.72);
                }
                .chat-camera-modes {
                    display: flex;
                    justify-content: center;
                    gap: 22px;
                    margin-bottom: 18px;
                }
                .chat-camera-modes button {
                    border: 0;
                    background: transparent;
                    color: rgba(255,255,255,.65);
                    font-size: 12px;
                    letter-spacing: .08em;
                    cursor: pointer;
                }
                .chat-camera-modes button.active { color: #E0C49C; font-weight: 700; }
                .chat-camera-actions {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    min-height: 72px;
                }
                .chat-camera-shutter {
                    width: 68px;
                    height: 68px;
                    border: 4px solid #fff;
                    border-radius: 50%;
                    background: #fff;
                    box-shadow: inset 0 0 0 3px #222;
                    cursor: pointer;
                }
                .chat-camera-shutter.video-mode { background: #c94b55; box-shadow: inset 0 0 0 3px #fff; }
                .chat-camera-shutter.recording { width: 54px; height: 54px; border-radius: 14px; background: #c94b55; }
                .chat-camera-recording-time {
                    position: absolute;
                    top: 18px;
                    left: 50%;
                    transform: translateX(-50%);
                    padding: 7px 12px;
                    border-radius: 20px;
                    background: rgba(0,0,0,.62);
                    font-size: 12px;
                    font-variant-numeric: tabular-nums;
                }
                .chat-camera-help { text-align: center; color: rgba(255,255,255,.68); font-size: 11px; margin-top: 10px; }
                @media (min-width: 700px) {
                    .chat-camera-stage { max-width: 900px; width: 100%; margin: 0 auto; }
                    .chat-camera-stage video { object-fit: contain; }
                }

                .chat-error {
                    color: #c44b4b;
                    font-size: 13px;
                    margin-bottom: 10px;
                    line-height: 1.5;
                }

                .chat-loading,
                .chat-unavailable {
                    max-width: 600px;
                    margin: 100px auto;
                    text-align: center;
                    color: var(--chat-muted);
                    line-height: 1.8;
                }

                .chat-file-preview {
                    display: flex;
                    align-items: center;
                    gap: 11px;
                    padding: 10px;
                    margin-bottom: 10px;
                    border: 1px solid var(--chat-border);
                    border-radius: 8px;
                    background: var(--chat-bg);
                }

                .chat-file-preview img,
                .chat-file-preview video {
                    width: 65px;
                    height: 65px;
                    object-fit: cover;
                    border-radius: 6px;
                }

                .chat-view-once-option {
                    display: flex;
                    align-items: center;
                    gap: 9px;
                    margin: 0 0 10px;
                    padding: 10px 12px;
                    border: 1px solid var(--chat-border);
                    border-radius: 8px;
                    color: var(--chat-text);
                    font-size: 13px;
                }

                .chat-view-once-option input {
                    accent-color: #793D4D;
                    width: 16px;
                    height: 16px;
                }

                .chat-view-once-option small {
                    display: block;
                    color: var(--chat-muted);
                    font-size: 11px;
                    margin-top: 2px;
                }

                /* WhatsApp-inspired View Once message treatment */
                .chat-view-once-card {
                    display: flex;
                    align-items: center;
                    gap: 11px;
                    box-sizing: border-box;
                    width: min(258px, 100%);
                    min-height: 58px;
                    padding: 4px 3px;
                    border: 0;
                    border-radius: 0;
                    background: transparent;
                    color: inherit;
                    text-align: left;
                }

                .chat-view-once-icon {
                    position: relative;
                    display: grid;
                    place-items: center;
                    flex: 0 0 43px;
                    width: 43px;
                    height: 43px;
                    box-sizing: border-box;
                    border: 2px solid currentColor;
                    border-radius: 50%;
                    background: rgba(255,255,255,.12);
                    color: inherit;
                    font-size: 21px;
                    font-weight: 500;
                    line-height: 1;
                }

                .chat-view-once-copy {
                    flex: 1;
                    min-width: 0;
                    font-size: 12px;
                    line-height: 1.45;
                }

                .chat-view-once-copy strong {
                    display: block;
                    color: inherit;
                    font-size: 14px;
                    font-weight: 600;
                }

                .chat-view-once-copy small {
                    display: block;
                    margin-top: 2px;
                    color: inherit;
                    opacity: .72;
                    font-size: 11px;
                }

                .chat-view-once-open {
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    margin-top: 4px;
                    padding: 0;
                    border: 0;
                    background: transparent;
                    color: inherit;
                    font-size: 12px;
                    font-weight: 600;
                    text-decoration: underline;
                    text-underline-offset: 3px;
                    cursor: pointer;
                }

                .chat-view-once-open:disabled {
                    opacity: .55;
                    cursor: not-allowed;
                }

                .chat-view-once-status {
                    display: block;
                    margin-top: 2px;
                    color: inherit;
                    opacity: .76;
                    font-size: 11px;
                }

                .chat-message.other .chat-view-once-icon {
                    background: rgba(0,0,0,.045);
                }

                .chat-message.own .chat-view-once-icon {
                    background: rgba(255,255,255,.13);
                }

                .chat-file-info {
                    flex: 1;
                    min-width: 0;
                    font-size: 11px;
                    color: var(--chat-muted);
                    overflow-wrap: anywhere;
                }

                .chat-remove-file {
                    border: none;
                    background: transparent;
                    color: var(--chat-muted);
                    cursor: pointer;
                    font-size: 22px;
                }

                .chat-media {
                    display: block;
                    width: 100%;
                    max-width: 300px;
                    max-height: 300px;
                    object-fit: contain;
                    border-radius: 8px;
                    cursor: zoom-in;
                }

                .chat-video-preview {
                    position: relative;
                    display: block;
                    width: 100%;
                    max-width: 330px;
                    padding: 0;
                    border: 0;
                    border-radius: 8px;
                    overflow: hidden;
                    background: #000;
                    cursor: pointer;
                }

                .chat-video-preview video {
                    display: block;
                    width: 100%;
                    max-height: 290px;
                    object-fit: contain;
                    pointer-events: none;
                }

                .chat-video-play {
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%);
                    width: 48px;
                    height: 48px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    background: rgba(0,0,0,.58);
                    pointer-events: none;
                }

                .chat-message-menu {
                    display: flex;
                    justify-content: flex-end;
                    gap: 12px;
                    margin-top: 8px;
                    padding-top: 7px;
                    border-top: 1px solid rgba(128,128,128,.25);
                    flex-wrap: wrap;
                }

                .chat-message-menu button {
                    border: none;
                    background: transparent;
                    color: inherit;
                    opacity: .85;
                    cursor: pointer;
                    padding: 2px 0;
                    font-size: 10px;
                    text-decoration: underline;
                }

                .chat-edited {
                    font-size: 10px;
                    opacity: .7;
                    font-style: italic;
                }

                .chat-edit-box {
                    width: 100%;
                    min-height: 75px;
                    padding: 9px;
                    border: 1px solid var(--chat-border);
                    border-radius: 5px;
                    resize: vertical;
                    font: inherit;
                    color: var(--chat-text);
                    background: var(--chat-bg);
                }

                .chat-edit-actions {
                    display: flex;
                    gap: 8px;
                    margin-top: 8px;
                }

                .chat-edit-actions button {
                    padding: 7px 11px;
                    border: 1px solid var(--chat-border);
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 11px;
                }

                /* Compact KAYTOW voice-note player */
                .voice-player {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    width: min(290px, 68vw);
                    min-width: 190px;
                    padding: 3px 1px;
                }

                .voice-player audio { display: none; }

                .voice-player-button {
                    width: 37px;
                    height: 37px;
                    flex-shrink: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border: none;
                    border-radius: 50%;
                    background: var(--chat-accent);
                    color: #E0C49C;
                    cursor: pointer;
                }

                .voice-player-own .voice-player-button {
                    background: rgba(255,255,255,.19);
                    color: white;
                }

                .voice-player-button:disabled {
                    opacity: .45;
                    cursor: not-allowed;
                }

                .voice-player-button svg {
                    width: 18px;
                    height: 18px;
                }

                .voice-player-track {
                    position: relative;
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    flex-direction: column;
                    gap: 3px;
                }

                .voice-player-wave {
                    height: 25px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 2px;
                    overflow: hidden;
                }

                .voice-player-wave span {
                    width: 3px;
                    min-width: 2px;
                    border-radius: 5px;
                    background: currentColor;
                    opacity: .32;
                }

                .voice-player-wave span.played {
                    opacity: 1;
                    color: var(--chat-accent);
                }

                .voice-player-own .voice-player-wave span.played {
                    color: #E0C49C;
                }

                .voice-player-track input {
                    position: absolute;
                    inset: 0;
                    width: 100%;
                    height: 25px;
                    opacity: 0;
                    cursor: pointer;
                }

                .voice-player-time {
                    display: flex;
                    justify-content: space-between;
                    font-size: 9px;
                    line-height: 1;
                    opacity: .7;
                    font-variant-numeric: tabular-nums;
                }

                .chat-voice-message {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    padding: 1px 0;
                }

                .chat-voice-duration {
                    font-size: 9px;
                    opacity: .65;
                    padding-left: 2px;
                }

                /* Compact recording composer */
                .chat-recording-bar {
                    display: flex;
                    align-items: center;
                    gap: 11px;
                    min-height: 43px;
                    flex: 1;
                    min-width: 0;
                    padding: 0 12px;
                    border: 1px solid rgba(196,75,75,.25);
                    border-radius: 24px;
                    background: rgba(196,75,75,.055);
                }

                .chat-recording-status {
                    display: flex;
                    align-items: center;
                    gap: 7px;
                    flex-shrink: 0;
                    color: #c44b4b;
                    font-size: 11px;
                    font-weight: 600;
                    font-variant-numeric: tabular-nums;
                }

                .chat-recording-dot {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    background: #c44b4b;
                    animation: chat-recording-pulse 1s infinite;
                }

                .chat-recording-wave {
                    flex: 1;
                    min-width: 25px;
                    height: 26px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 3px;
                    overflow: hidden;
                }

                .chat-recording-wave span {
                    width: 3px;
                    height: 7px;
                    border-radius: 5px;
                    background: #c44b4b;
                    animation: chat-wave 650ms ease-in-out infinite alternate;
                }

                .chat-recording-wave span:nth-child(2n) { animation-delay: 120ms; }
                .chat-recording-wave span:nth-child(3n) { animation-delay: 260ms; }
                .chat-recording-wave span:nth-child(4n) { animation-delay: 390ms; }

                @keyframes chat-wave {
                    from { transform: scaleY(.45); opacity: .55; }
                    to { transform: scaleY(1.5); opacity: 1; }
                }

                @keyframes chat-recording-pulse {
                    50% { opacity: .25; }
                }

                .chat-modal {
                    position: fixed;
                    inset: 0;
                    z-index: 9999;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 20px;
                    background: rgba(0,0,0,.96);
                    touch-action: manipulation;
                }

                .chat-modal-content {
                    position: relative;
                    width: 100%;
                    height: 100%;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 15px;
                }

                .chat-modal-content img,
                .chat-modal-content video {
                    max-width: 96vw;
                    max-height: 82vh;
                    object-fit: contain;
                    user-select: none;
                    -webkit-user-select: none;
                }

                .chat-modal-content video {
                    width: auto;
                    height: auto;
                    background: #000;
                }

                .chat-modal-top {
                    position: fixed;
                    top: 18px;
                    right: 20px;
                    left: 20px;
                    display: flex;
                    justify-content: flex-end;
                    align-items: center;
                    gap: 12px;
                    z-index: 2;
                    pointer-events: none;
                }

                .chat-modal-top button {
                    pointer-events: auto;
                    width: 43px;
                    height: 43px;
                    border: 1px solid rgba(255,255,255,.35);
                    border-radius: 50%;
                    color: white;
                    background: rgba(25,25,25,.6);
                    cursor: pointer;
                    font-size: 22px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .chat-modal-top .chat-modal-save {
                    width: auto;
                    height: 42px;
                    padding: 0 15px;
                    border-radius: 22px;
                    font-size: 13px;
                    gap: 7px;
                }

                .chat-modal-controls {
                    position: fixed;
                    bottom: 25px;
                    left: 20px;
                    right: 20px;
                    z-index: 2;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 12px;
                    transition: opacity .18s ease;
                }

                .chat-video-controls {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    width: min(600px, 90vw);
                    padding: 10px 14px;
                    border-radius: 12px;
                    background: rgba(0,0,0,.65);
                    color: white;
                }

                .chat-video-controls button {
                    flex-shrink: 0;
                    width: 38px;
                    height: 38px;
                    padding: 0;
                    border: none;
                    border-radius: 50%;
                    background: rgba(255,255,255,.15);
                    color: white;
                    font-size: 16px;
                    cursor: pointer;
                }

                .chat-video-controls input {
                    flex: 1;
                    min-width: 0;
                    accent-color: #D49AA8;
                    cursor: pointer;
                }

                .chat-video-clock {
                    flex-shrink: 0;
                    font-size: 11px;
                    font-variant-numeric: tabular-nums;
                }

                .chat-viewer-hidden {
                    opacity: 0;
                    pointer-events: none;
                }

                @media (max-width: 500px) {
                    .velora-chat { padding: 25px 10px 50px; }
                    .chat-header { padding: 17px; }
                    .chat-header-divider { margin: 2px 10px; }
                    .chat-messages { padding: 17px; min-height: 350px; }
                    .chat-search { padding: 13px 17px; }
                    .chat-compose { padding: 13px 12px; }
                    .chat-message { max-width: 88%; }
                    .chat-form { gap: 6px; }
                    .chat-attach-button,
                    .chat-voice-button,
                    .chat-camera-button,
                    .chat-discard-button { width: 38px; height: 38px; }
                    .chat-send { width: 40px; height: 40px; }
                    .chat-modal { padding: 8px; }
                    .chat-modal-content img,
                    .chat-modal-content video { max-width: 98vw; max-height: 80vh; }
                    .chat-modal-controls { bottom: 18px; }
                    .chat-recording-bar { gap: 7px; padding: 0 9px; }
                    .chat-recording-status { font-size: 10px; }
                    .voice-player { min-width: 175px; }
                }
            `}</style>

            <main className="velora-chat">
                {loading ? (
                    <div className="chat-loading">Loading your conversation...</div>
                ) : error && messages.length === 0 ? (
                    <div className="chat-unavailable">
                        <h2>Conversation unavailable</h2>
                        <p>{error}</p>
                        <Link to="/messages" className="chat-back">Back to Messages</Link>
                    </div>
                ) : (
                    <section className="chat-container">
                        <header className="chat-header">
                            <div className="chat-header-content">
                                <Link to="/messages" className="chat-back">
                                    ← Back to Messages
                                </Link>
                                <div className="chat-partner-heading">
                                    {partnerProfileId ? (
                                        <Link
                                            to={`/profile/${partnerProfileId}`}
                                            state={{ returnTo: `/chat/${matchId}` }}
                                            className="chat-partner-photo-link"
                                            aria-label={`View ${partnerName}'s profile`}
                                            title="View profile"
                                        >
                                            {partnerPhotoUrl ? (
                                                <img src={partnerPhotoUrl} alt="" />
                                            ) : (
                                                <span className="chat-partner-photo-placeholder">
                                                    {partnerName.charAt(0).toUpperCase()}
                                                </span>
                                            )}
                                        </Link>
                                    ) : (
                                        <div className="chat-partner-photo-link" aria-hidden="true">
                                            {partnerPhotoUrl ? (
                                                <img src={partnerPhotoUrl} alt="" />
                                            ) : (
                                                <span className="chat-partner-photo-placeholder">
                                                    {partnerName.charAt(0).toUpperCase()}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                    <h1>{partnerName}</h1>
                                </div>

                                {partnerRecording ? (
                                    <div className="chat-partner-recording">
                                        <span className="chat-recording-dot" />
                                        Recording a voice note…
                                    </div>
                                ) : (
                                    <div className="chat-subtitle">
                                        Your KAYTOW conversation
                                    </div>
                                )}
                            </div>

                            <div className="chat-header-actions">
                                <div className="chat-header-divider" />
                                <button
                                    type="button"
                                    className="chat-search-toggle"
                                    onClick={toggleMessageSearch}
                                    aria-label={showMessageSearch ? 'Close message search' : 'Search messages'}
                                    title={showMessageSearch ? 'Close search' : 'Search messages'}
                                >
                                    {showMessageSearch ? (
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                            <path d="M18 6L6 18" />
                                            <path d="M6 6l12 12" />
                                        </svg>
                                    ) : (
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                            <circle cx="11" cy="11" r="7" />
                                            <path d="m20 20-4-4" />
                                        </svg>
                                    )}
                                </button>
                            </div>
                        </header>

                        {showMessageSearch && (
                            <div className="chat-search">
                                <input
                                    ref={messageSearchInputRef}
                                    className="chat-search-input"
                                    type="search"
                                    value={messageSearch}
                                    onChange={event => changeMessageSearch(event.target.value)}
                                    placeholder="Search messages..."
                                    aria-label="Search messages in this conversation"
                                />

                                {messageSearch.trim() && (
                                    <div className="chat-search-results">
                                        <span>
                                            {messageSearchResults.length
                                                ? `${activeSearchIndex + 1} of ${messageSearchResults.length} matching messages`
                                                : 'No matching messages found'}
                                        </span>

                                        {messageSearchResults.length > 1 && (
                                            <div className="chat-search-actions">
                                                <button type="button" onClick={() => moveSearchResult(-1)}>Previous</button>
                                                <button type="button" onClick={() => moveSearchResult(1)}>Next</button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        <div
                            className="chat-messages"
                            onClick={event => {
                                if (!event.target.closest('.chat-message')) {
                                    setActiveMessageMenuId(null)
                                }
                            }}
                        >
                            {messages.length === 0 ? (
                                <div className="chat-empty">
                                    <div>♡</div>
                                    <p>Your connection starts here.<br />Send the first message.</p>
                                </div>
                            ) : (
                                messages.map(item => {
                                    const own = item.sender_id === user?.id
                                    const readAt = readReceipts[item.id]
                                    const deleted = Boolean(item.deleted_at)
                                    const isMedia = item.message_kind === 'media'
                                    const isVoice = item.message_kind === 'voice'
                                    const isImage = item.media_type?.startsWith('image/')
                                    const isVideo = item.media_type?.startsWith('video/')
                                    const menuOpen = activeMessageMenuId === item.id

                                    return (
                                        <div
                                            key={item.id}
                                            id={`chat-message-${item.id}`}
                                            className={[
                                                'chat-message',
                                                own ? 'own' : 'other',
                                                (isMedia || isVoice) && !deleted ? 'has-media' : '',
                                                messageSearchResults[activeSearchIndex]?.id === item.id ? 'search-highlight' : ''
                                            ].filter(Boolean).join(' ')}
                                            onPointerDown={event => {
                                                if (event.pointerType === 'mouse' && event.button !== 0) return
                                                if (event.target.closest('button, video, audio, input, textarea')) return
                                                startMessageHold(item.id)
                                            }}
                                            onPointerUp={cancelMessageHold}
                                            onPointerLeave={cancelMessageHold}
                                            onPointerCancel={cancelMessageHold}
                                            onContextMenu={event => handleMessageContextMenu(event, item.id)}
                                        >
                                            {deleted ? (
                                                <span className="chat-edited">This message was deleted.</span>
                                            ) : editingMessageId === item.id ? (
                                                <>
                                                    <textarea
                                                        className="chat-edit-box"
                                                        value={editingBody}
                                                        maxLength={2000}
                                                        onChange={event => setEditingBody(event.target.value)}
                                                    />
                                                    <div className="chat-edit-actions">
                                                        <button
                                                            type="button"
                                                            disabled={savingEdit || !editingBody.trim()}
                                                            onClick={() => editMessage(item)}
                                                        >
                                                            {savingEdit ? 'Saving...' : 'Save'}
                                                        </button>
                                                        <button type="button" onClick={cancelEditing}>Cancel</button>
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    {isMedia && item.is_view_once && (
                                                        <div className="chat-view-once-card">
                                                            <div className="chat-view-once-icon" aria-hidden="true">1×</div>
                                                            <div className="chat-view-once-copy">
                                                                <strong>{isImage ? 'Photo' : 'Video'}</strong>
                                                                {own ? (
                                                                    <span className="chat-view-once-status">
                                                                        {item.view_once_opened_at
                                                                            ? `Opened ${new Date(item.view_once_opened_at).toLocaleString()}`
                                                                            : 'Not opened yet'}
                                                                    </span>
                                                                ) : item.view_once_opened_at ? (
                                                                    <span className="chat-view-once-status">Already opened</span>
                                                                ) : !item.view_once_expires_at || new Date(item.view_once_expires_at).getTime() <= Date.now() ? (
                                                                    <span className="chat-view-once-status">Expired</span>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        className="chat-view-once-open"
                                                                        disabled={openingViewOnceId === item.id}
                                                                        onClick={event => {
                                                                            event.stopPropagation()
                                                                            openViewOnceMedia(item)
                                                                        }}
                                                                    >
                                                                        {openingViewOnceId === item.id ? 'Opening…' : 'Open once'}
                                                                    </button>
                                                                )}
                                                                {!own && !item.view_once_opened_at && item.view_once_expires_at && new Date(item.view_once_expires_at).getTime() > Date.now() && (
                                                                    <small>Expires {new Date(item.view_once_expires_at).toLocaleDateString()}</small>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {!item.is_view_once && isMedia && isImage && (
                                                        item.media_url ? (
                                                            <img
                                                                className="chat-media"
                                                                src={item.media_url}
                                                                alt={item.media_name || 'Shared photo'}
                                                                onClick={event => {
                                                                    event.stopPropagation()
                                                                    openMediaViewer(item)
                                                                }}
                                                            />
                                                        ) : (
                                                            <p>Photo unavailable</p>
                                                        )
                                                    )}

                                                    {!item.is_view_once && isMedia && isVideo && (
                                                        item.media_url ? (
                                                            <button
                                                                type="button"
                                                                className="chat-video-preview"
                                                                aria-label="Open video full screen"
                                                                onClick={event => {
                                                                    event.stopPropagation()
                                                                    openMediaViewer(item)
                                                                }}
                                                            >
                                                                <video
                                                                    src={item.media_url}
                                                                    preload="metadata"
                                                                    muted
                                                                    playsInline
                                                                />
                                                                <span className="chat-video-play">
                                                                    <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor">
                                                                        <path d="M8 5v14l11-7z" />
                                                                    </svg>
                                                                </span>
                                                            </button>
                                                        ) : (
                                                            <p>Video unavailable</p>
                                                        )
                                                    )}

                                                    {isVoice && (
                                                        <div className="chat-voice-message">
                                                            <VoiceNotePlayer
                                                                src={item.media_url}
                                                                duration={item.voice_duration_seconds}
                                                                own={own}
                                                            />
                                                            <span className="chat-voice-duration">
                                                                Voice note
                                                            </span>
                                                        </div>
                                                    )}

                                                    {item.body && <div>{item.body}</div>}

                                                    {item.edited_at && (
                                                        <span className="chat-edited">Edited</span>
                                                    )}
                                                </>
                                            )}

                                            <span className="chat-time">
                                                {new Date(item.created_at).toLocaleTimeString(undefined, {
                                                    hour: 'numeric',
                                                    minute: '2-digit'
                                                })}
                                            </span>

                                            {own && !item.is_view_once && (
                                                <span className="chat-status">
                                                    {readAt
                                                        ? `Read · ${new Date(readAt).toLocaleTimeString(undefined, {
                                                            hour: 'numeric',
                                                            minute: '2-digit'
                                                        })}`
                                                        : item.delivered_at
                                                            ? 'Delivered'
                                                            : 'Sent'}
                                                </span>
                                            )}

                                            {!deleted && menuOpen && editingMessageId !== item.id && (
                                                <div
                                                    className="chat-message-menu"
                                                    onPointerDown={event => event.stopPropagation()}
                                                >
                                                    {own && !isMedia && !isVoice && (
                                                        <button type="button" onClick={() => startEditing(item)}>
                                                            Edit
                                                        </button>
                                                    )}

                                                    <button type="button" onClick={() => deleteMessage(item, false)}>
                                                        Delete for me
                                                    </button>

                                                    {own && (
                                                        <button type="button" onClick={() => deleteMessage(item, true)}>
                                                            Delete for everyone
                                                        </button>
                                                    )}

                                                    <button type="button" onClick={() => setActiveMessageMenuId(null)}>
                                                        Close
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )
                                })
                            )}
                        </div>

                        <div className="chat-compose">
                            {!isPremium && (textLimitReached || mediaLimitReached) && (
                                <div className="chat-limit-notice">
                                    {textLimitReached && mediaLimitReached
                                        ? 'You have reached your free messaging limits in this conversation.'
                                        : textLimitReached
                                            ? 'You have used your 2 free text messages and voice notes in this conversation.'
                                            : 'You have used your free photo or video message in this conversation.'}
                                </div>
                            )}

                            {error && <div className="chat-error">{error}</div>}

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,video/x-matroska"
                                hidden
                                onChange={handleFileSelection}
                            />

                            {selectedFile && (
                                <div className="chat-file-preview">
                                    {selectedFile.type.startsWith('image/') ? (
                                        <img src={selectedPreviewUrl} alt="Selected media preview" />
                                    ) : (
                                        <video src={selectedPreviewUrl} controls />
                                    )}

                                    <div className="chat-file-info">
                                        <strong>{selectedFile.name}</strong>
                                        <br />
                                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                                        <br />
                                        Add an optional caption above.
                                    </div>

                                    <button
                                        type="button"
                                        className="chat-remove-file"
                                        disabled={uploading}
                                        onClick={() => {
                                            setSelectedFile(null)
                                            setSendAsViewOnce(false)
                                        }}
                                        aria-label="Remove selected file"
                                    >
                                        ×
                                    </button>
                                </div>
                            )}

                            {selectedFile && (
                                <label className="chat-view-once-option">
                                    <input
                                        type="checkbox"
                                        checked={sendAsViewOnce}
                                        onChange={event => setSendAsViewOnce(event.target.checked)}
                                        disabled={uploading}
                                    />
                                    <span>
                                        <strong>View Once</strong>
                                        <small>Recipient can open it once. Unopened media expires after 7 days.</small>
                                    </span>
                                </label>
                            )}

                            <form className="chat-form" onSubmit={handleSend}>
                                {isRecording ? (
                                    <>
                                        <div className="chat-recording-bar">
                                            <div className="chat-recording-status">
                                                <span className="chat-recording-dot" />
                                                <span>{formatDuration(recordingSeconds)}</span>
                                            </div>

                                            <div className="chat-recording-wave" aria-label="Recording waveform">
                                                {Array.from({ length: 19 }, (_, index) => (
                                                    <span key={index} />
                                                ))}
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            className="chat-discard-button"
                                            onClick={cancelVoiceRecording}
                                            aria-label="Discard voice recording"
                                            title="Discard recording"
                                        >
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M3 6h18" />
                                                <path d="M8 6V4h8v2" />
                                                <path d="m19 6-1 14H6L5 6" />
                                                <path d="M10 11v5M14 11v5" />
                                            </svg>
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <input
                                            className="chat-input"
                                            type="text"
                                            value={message}
                                            onChange={event => setMessage(event.target.value)}
                                            placeholder={selectedFile ? 'Add a caption (optional)...' : 'Write a message...'}
                                            maxLength={2000}
                                            disabled={
                                                sending ||
                                                uploading ||
                                                voiceSending ||
                                                textLimitReached
                                            }
                                        />

                                        {!message.trim() && (
                                            <button
                                                type="button"
                                                className="chat-camera-button"
                                                disabled={
                                                    uploading ||
                                                    mediaLimitReached ||
                                                    voiceSending ||
                                                    Boolean(selectedFile)
                                                }
                                                onClick={() => startCamera('user')}
                                                aria-label="Open camera"
                                                title="Take a photo or record a video"
                                            >
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M14 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9" />
                                                    <path d="m14 5 2-2h3l2 3v3" />
                                                    <circle cx="12" cy="12" r="3.2" />
                                                </svg>
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            className="chat-attach-button"
                                            disabled={
                                                uploading ||
                                                mediaLimitReached ||
                                                voiceSending
                                            }
                                            onClick={() => fileInputRef.current?.click()}
                                            aria-label="Attach a photo or video"
                                            title="Attach a photo or video"
                                        >
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="m21.4 11.1-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.9 1.9 0 0 1-2.6-2.6l8.5-8.5" />
                                            </svg>
                                        </button>

                                        {!message.trim() && (
                                            <button
                                                type="button"
                                                className="chat-voice-button"
                                                disabled={
                                                    textLimitReached ||
                                                    Boolean(selectedFile) ||
                                                    sending ||
                                                    uploading ||
                                                    voiceSending
                                                }
                                                onClick={startVoiceRecording}
                                                aria-label="Record a voice note"
                                                title="Record a voice note"
                                            >
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                    <rect x="9" y="2" width="6" height="13" rx="3" />
                                                    <path d="M5 10v2a7 7 0 0 0 14 0v-2" />
                                                    <path d="M12 19v3M8 22h8" />
                                                </svg>
                                            </button>
                                        )}
                                    </>
                                )}

                                {(message.trim() || selectedFile || isRecording) && (
                                    <button
                                        className="chat-send"
                                        type="submit"
                                        disabled={
                                            sending ||
                                            uploading ||
                                            voiceSending ||
                                            (
                                                !isRecording &&
                                                (!selectedFile && (!message.trim() || textLimitReached))
                                            )
                                        }
                                        aria-label={isRecording ? 'Send voice recording' : 'Send message'}
                                        title={isRecording ? 'Send voice note' : 'Send message'}
                                    >
                                        {uploading || voiceSending || sending ? (
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                                <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
                                            </svg>
                                        ) : (
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M4 12 20 4l-5 16-3-7-8-1Z" />
                                                <path d="m12 13 8-9" />
                                            </svg>
                                        )}
                                    </button>
                                )}
                            </form>

                            {isRecording && (
                                <div className="chat-limit-notice" style={{ marginTop: 7 }}>
                                    Tap the send arrow whenever you're ready. Maximum 5 minutes.
                                </div>
                            )}

                            {voiceSending && (
                                <div className="chat-limit-notice" style={{ marginTop: 7 }}>
                                    Sending your voice note…
                                </div>
                            )}
                        </div>
                    </section>
                )}
            </main>

            {cameraOpen && (
                <div className="chat-camera-overlay" role="dialog" aria-modal="true" aria-label="KAYTOW camera">
                    <div className="chat-camera-top">
                        <button type="button" onClick={closeCamera} aria-label="Close camera" title="Close camera">
                            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m18 6-12 12M6 6l12 12" /></svg>
                        </button>
                        <strong style={{ fontFamily: 'Georgia, serif', fontWeight: 400, letterSpacing: '.04em' }}>KAYTOW CAMERA</strong>
                        <button className="chat-camera-switch" type="button" onClick={switchCamera} disabled={cameraRecording} aria-label="Switch camera" title="Switch camera">
                            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7h-3l-2-2H9L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z" /><circle cx="12" cy="13" r="3.5" /><path d="m16 3 2 2-2 2" /></svg>
                        </button>
                    </div>
                    <div className="chat-camera-stage">
                        <video
                            ref={cameraVideoRef}
                            autoPlay
                            muted
                            playsInline
                            className={cameraFacing === 'user' ? 'front-camera' : ''}
                        />
                        {cameraRecording && <div className="chat-camera-recording-time">● {formatDuration(cameraSeconds)} / 01:00</div>}
                    </div>
                    <div className="chat-camera-bottom">
                        <div className="chat-camera-modes">
                            <button type="button" className={cameraMode === 'photo' ? 'active' : ''} onClick={() => !cameraRecording && setCameraMode('photo')} disabled={cameraRecording}>PHOTO</button>
                            <button type="button" className={cameraMode === 'video' ? 'active' : ''} onClick={() => !cameraRecording && setCameraMode('video')} disabled={cameraRecording}>VIDEO</button>
                        </div>
                        <div className="chat-camera-actions">
                            {cameraMode === 'photo' ? (
                                <button type="button" className="chat-camera-shutter" onClick={captureCameraPhoto} aria-label="Take photo" title="Take photo" />
                            ) : (
                                <button
                                    type="button"
                                    className={`chat-camera-shutter video-mode ${cameraRecording ? 'recording' : ''}`}
                                    onClick={cameraRecording ? stopCameraVideoRecording : startCameraVideoRecording}
                                    aria-label={cameraRecording ? 'Stop video recording' : 'Start video recording'}
                                    title={cameraRecording ? 'Stop recording' : 'Start recording'}
                                />
                            )}
                        </div>
                        <div className="chat-camera-help">
                            {cameraMode === 'photo' ? 'Tap to take a photo' : cameraRecording ? 'Tap the red button to finish recording' : 'Tap the red button to start · Up to 60 seconds'}
                        </div>
                    </div>
                </div>
            )}

            {viewingMedia && (
                <div
                    className="chat-modal"
                    onClick={toggleViewerControls}
                    role="presentation"
                >
                    <div className="chat-modal-content">
                        {viewingMedia.media_type?.startsWith('image/') ? (
                            <img
                                src={viewingMedia.media_url}
                                alt={viewingMedia.media_name || 'Shared photo'}
                                draggable="false"
                            />
                        ) : (
                            <video
                                ref={viewerVideoRef}
                                src={viewingMedia.media_url}
                                autoPlay
                                playsInline
                                onClick={event => event.stopPropagation()}
                                onLoadedMetadata={event => {
                                    setVideoDuration(event.currentTarget.duration || 0)
                                }}
                                onTimeUpdate={event => {
                                    setVideoTime(event.currentTarget.currentTime)
                                }}
                                onPlay={() => setVideoPlaying(true)}
                                onPause={() => setVideoPlaying(false)}
                                onEnded={() => setVideoPlaying(false)}
                            />
                        )}
                    </div>

                    <div className={`chat-modal-top ${viewerControlsVisible ? '' : 'chat-viewer-hidden'}`}>
                        {viewingMedia.is_view_once && (
                            <span style={{ color: 'white', background: 'rgba(25,25,25,.65)', borderRadius: 20, padding: '9px 13px', fontSize: 12 }}>
                                View Once · Close to finish
                            </span>
                        )}
                        {!viewingMedia.is_view_once && <button
                            type="button"
                            className="chat-modal-save"
                            onClick={event => {
                                event.stopPropagation()
                                saveMedia(viewingMedia)
                            }}
                            aria-label="Save media to device"
                        >
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                <path d="m7 10 5 5 5-5" />
                                <path d="M12 15V3" />
                            </svg>
                            Save
                        </button>}

                        <button
                            type="button"
                            onClick={event => {
                                event.stopPropagation()
                                closeMediaViewer()
                            }}
                            aria-label="Close media viewer"
                        >
                            ×
                        </button>
                    </div>

                    {viewingMedia.media_type?.startsWith('video/') && (
                        <div
                            className={`chat-modal-controls ${viewerControlsVisible ? '' : 'chat-viewer-hidden'}`}
                            onClick={event => event.stopPropagation()}
                        >
                            <div className="chat-video-controls">
                                <button
                                    type="button"
                                    onClick={toggleVideoPlayback}
                                    aria-label={videoPlaying ? 'Pause video' : 'Play video'}
                                >
                                    {videoPlaying ? 'Ⅱ' : '▶'}
                                </button>

                                <span className="chat-video-clock">
                                    {formatDuration(Math.floor(videoTime))}
                                </span>

                                <input
                                    type="range"
                                    min="0"
                                    max={videoDuration || 0}
                                    step="0.1"
                                    value={Math.min(videoTime, videoDuration || 0)}
                                    onChange={seekVideo}
                                    aria-label="Video progress"
                                />

                                <span className="chat-video-clock">
                                    {formatDuration(Math.floor(videoDuration))}
                                </span>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </>
    )
}

export default Chat
