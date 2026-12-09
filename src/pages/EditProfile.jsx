
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Country, City } from 'country-state-city'
import { supabase } from '../supabaseClient'

const intentions = ['Love', 'Dating', 'Friendship']
const MAX_PHOTOS = 6
const MIN_PHOTOS = 2
const MAX_PHOTO_SIZE = 5 * 1024 * 1024
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const countries = Country.getAllCountries().sort((a, b) =>
    a.name.localeCompare(b.name)
)

function getAge(dateOfBirth) {
    if (!dateOfBirth) return null

    const [year, month, day] = dateOfBirth.split('-').map(Number)
    const today = new Date()

    let age = today.getFullYear() - year

    if (
        today.getMonth() + 1 < month ||
        (today.getMonth() + 1 === month && today.getDate() < day)
    ) {
        age--
    }

    return age
}

function getTodayDate() {
    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, '0')
    const day = String(today.getDate()).padStart(2, '0')

    return `${year}-${month}-${day}`
}

function normalizeGender(gender) {
    if (gender === 'Man') return 'Male'
    if (gender === 'Woman') return 'Female'

    return gender === 'Male' || gender === 'Female' ? gender : ''
}

function getFlag(countryCode) {
    return countryCode
        .toUpperCase()
        .replace(/./g, char =>
            String.fromCodePoint(127397 + char.charCodeAt(0))
        )
}

function EditProfile() {
    const navigate = useNavigate()
    const fileInputRef = useRef(null)
    const replaceInputRefs = useRef([])
    const previewUrlsRef = useRef(new Set())

    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [errorMessage, setErrorMessage] = useState('')
    const [successMessage, setSuccessMessage] = useState('')

    const [originalProfile, setOriginalProfile] = useState(null)
    const [originalPhotoRows, setOriginalPhotoRows] = useState([])

    const [formData, setFormData] = useState({
        display_name: '',
        date_of_birth: '',
        gender: '',
        interested_in: '',
        connection_intentions: [],
        bio: '',
        country: '',
        city: '',
    })

    const [photos, setPhotos] = useState([])

    const selectedCountry = countries.find(
        country => country.name === formData.country
    )

    const cities = useMemo(() => {
        if (!selectedCountry) return []

        return (City.getCitiesOfCountry(selectedCountry.isoCode) || [])
            .map(city => city.name)
            .filter((city, index, array) => array.indexOf(city) === index)
            .sort((a, b) => a.localeCompare(b))
    }, [selectedCountry])

    useEffect(() => {
        let active = true

        async function loadProfile() {
            try {
                const {
                    data: { user },
                    error: authError,
                } = await supabase.auth.getUser()

                if (authError || !user) {
                    navigate('/login', { replace: true })
                    return
                }

                if (!active) return

                setUser(user)

                const { data: profile, error: profileError } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .maybeSingle()

                if (!active) return

                if (profileError) {
                    setErrorMessage('We could not load your profile. Please try again.')
                    setLoading(false)
                    return
                }

                if (!profile) {
                    navigate('/profile-setup', { replace: true })
                    return
                }

                setOriginalProfile(profile)

                const { data: privateDetails, error: privateError } =
                    await supabase
                        .from('profile_private_details')
                        .select('date_of_birth')
                        .eq('profile_id', user.id)
                        .maybeSingle()

                if (!active) return

                if (privateError) {
                    setErrorMessage(
                        'We could not load your private profile details. Please try again.'
                    )
                    setLoading(false)
                    return
                }

                setFormData({
                    display_name: profile.display_name || '',
                    date_of_birth: privateDetails?.date_of_birth || '',
                    gender: normalizeGender(profile.gender),
                    interested_in: profile.interested_in || '',
                    connection_intentions: profile.connection_intentions || [],
                    bio: profile.bio || '',
                    country: profile.country || '',
                    city: profile.city || '',
                })

                const { data: photoRows, error: photoError } = await supabase
                    .from('profile_photos')
                    .select('id, storage_path, display_order')
                    .eq('profile_id', user.id)
                    .order('display_order', { ascending: true })

                if (!active) return

                if (photoError) {
                    setErrorMessage(
                        'We could not load your profile photos. Please try again.'
                    )
                    setLoading(false)
                    return
                }

                const savedRows = photoRows || []
                setOriginalPhotoRows(savedRows)

                let loadedPhotos = []

                if (savedRows.length > 0) {
                    loadedPhotos = await Promise.all(
                        savedRows.map(async photo => {
                            const { data, error } = await supabase.storage
                                .from('profile-photos')
                                .createSignedUrl(photo.storage_path, 3600)

                            return {
                                id: photo.id,
                                storagePath: photo.storage_path,
                                displayOrder: photo.display_order,
                                previewUrl: error ? '' : data?.signedUrl || '',
                                file: null,
                            }
                        })
                    )
                } else if (profile.profile_photo_path) {
                    const { data, error } = await supabase.storage
                        .from('profile-photos')
                        .createSignedUrl(profile.profile_photo_path, 3600)

                    loadedPhotos = [{
                        id: null,
                        storagePath: profile.profile_photo_path,
                        displayOrder: 0,
                        previewUrl: error ? '' : data?.signedUrl || '',
                        file: null,
                    }]
                }

                if (!active) return

                setPhotos(loadedPhotos)
                setLoading(false)
            } catch (error) {
                console.error('Profile loading error:', error)

                if (active) {
                    setErrorMessage(
                        'Something went wrong while loading your profile. Please try again.'
                    )
                    setLoading(false)
                }
            }
        }

        loadProfile()

        return () => {
            active = false
        }
    }, [navigate])

    useEffect(() => {
        return () => {
            previewUrlsRef.current.forEach(url => URL.revokeObjectURL(url))
            previewUrlsRef.current.clear()
        }
    }, [])

    function updateField(field, value) {
        setFormData(previous => ({
            ...previous,
            [field]: value,
        }))

        setSuccessMessage('')
        setErrorMessage('')
    }

    function handleCountryChange(countryName) {
        setFormData(previous => ({
            ...previous,
            country: countryName,
            city: '',
        }))

        setSuccessMessage('')
        setErrorMessage('')
    }

    function toggleIntention(intention) {
        setFormData(previous => {
            const selected = previous.connection_intentions

            return {
                ...previous,
                connection_intentions: selected.includes(intention)
                    ? selected.filter(item => item !== intention)
                    : [...selected, intention],
            }
        })

        setSuccessMessage('')
        setErrorMessage('')
    }

    function createPhotoPreview(file) {
        const previewUrl = URL.createObjectURL(file)
        previewUrlsRef.current.add(previewUrl)
        return previewUrl
    }

    function revokePhotoPreview(photo) {
        if (photo?.file && photo.previewUrl) {
            URL.revokeObjectURL(photo.previewUrl)
            previewUrlsRef.current.delete(photo.previewUrl)
        }
    }

    function validatePhoto(file) {
        if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
            return 'Only JPEG, PNG and WebP images are allowed.'
        }

        if (file.size > MAX_PHOTO_SIZE) {
            return `${file.name} is larger than 5 MB.`
        }

        return ''
    }

    function handlePhotoChange(event) {
        const files = Array.from(event.target.files || [])

        if (files.length === 0) return

        setErrorMessage('')
        setSuccessMessage('')

        const availableSlots = MAX_PHOTOS - photos.length

        if (availableSlots <= 0) {
            setErrorMessage('You can have a maximum of 6 profile photos.')
            event.target.value = ''
            return
        }

        const acceptedPhotos = []
        let validationMessage = ''

        for (const file of files) {
            const validationError = validatePhoto(file)

            if (validationError) {
                validationMessage = validationError
                continue
            }

            if (acceptedPhotos.length >= availableSlots) {
                validationMessage = 'You can have a maximum of 6 profile photos.'
                break
            }

            acceptedPhotos.push(file)
        }

        const newPhotos = acceptedPhotos.map(file => ({
            id: null,
            storagePath: null,
            displayOrder: 0,
            previewUrl: createPhotoPreview(file),
            file,
        }))

        if (newPhotos.length > 0) {
            setPhotos(previous => [...previous, ...newPhotos])
        }

        if (validationMessage) {
            setErrorMessage(validationMessage)
        }

        event.target.value = ''
    }

    function handleReplacePhoto(index, event) {
        const file = event.target.files?.[0]

        if (!file) return

        setErrorMessage('')
        setSuccessMessage('')

        const validationError = validatePhoto(file)

        if (validationError) {
            setErrorMessage(validationError)
            event.target.value = ''
            return
        }

        const newPreviewUrl = createPhotoPreview(file)

        setPhotos(previous => {
            const updated = [...previous]

            revokePhotoPreview(updated[index])

            updated[index] = {
                id: null,
                storagePath: null,
                displayOrder: index,
                previewUrl: newPreviewUrl,
                file,
            }

            return updated
        })

        event.target.value = ''
    }

    function removePhoto(index) {
        if (photos.length <= MIN_PHOTOS) {
            setErrorMessage('Your profile must have at least 2 photos.')
            return
        }

        const photo = photos[index]
        revokePhotoPreview(photo)

        setPhotos(previous =>
            previous.filter((_, photoIndex) => photoIndex !== index)
        )

        setErrorMessage('')
        setSuccessMessage('')
    }

    function movePhoto(index, direction) {
        const destination = index + direction

        if (destination < 0 || destination >= photos.length) return

        setPhotos(previous => {
            const updated = [...previous]
            const [movedPhoto] = updated.splice(index, 1)
            updated.splice(destination, 0, movedPhoto)
            return updated
        })

        setSuccessMessage('')
        setErrorMessage('')
    }

    async function restorePhotoRows(rows, profileId) {
        const { error: deleteError } = await supabase
            .from('profile_photos')
            .delete()
            .eq('profile_id', profileId)

        if (deleteError) {
            console.error('Could not clear photo records during rollback:', deleteError)
            return false
        }

        if (rows.length > 0) {
            const { error } = await supabase
                .from('profile_photos')
                .insert(rows.map(photo => ({
                    profile_id: profileId,
                    storage_path: photo.storage_path,
                    display_order: photo.display_order,
                })))

            if (error) {
                console.error('Could not restore previous photo records:', error)
                return false
            }
        }

        return true
    }

    async function removeUploadedFiles(paths) {
        if (paths.length === 0) return

        const { error } = await supabase.storage
            .from('profile-photos')
            .remove(paths)

        if (error) {
            console.error('Uploaded files could not be cleaned up:', error)
        }
    }

    async function handleSave(event) {
        event.preventDefault()

        setErrorMessage('')
        setSuccessMessage('')

        if (!user || !originalProfile) {
            setErrorMessage('Your account information is unavailable. Please reload the page.')
            return
        }

        if (!formData.display_name.trim()) {
            setErrorMessage('Please enter your display name.')
            return
        }

        if (!formData.date_of_birth) {
            setErrorMessage('Your date of birth is required.')
            return
        }

        const age = getAge(formData.date_of_birth)

        if (
            age === null ||
            formData.date_of_birth < '1900-01-01' ||
            formData.date_of_birth > getTodayDate()
        ) {
            setErrorMessage('Please enter a valid date of birth.')
            return
        }

        if (age < 18) {
            setErrorMessage('You must be at least 18 years old to use KAYTOW.')
            return
        }

        if (!['Male', 'Female'].includes(formData.gender)) {
            setErrorMessage('Please select your gender.')
            return
        }

        if (formData.connection_intentions.length === 0) {
            setErrorMessage('Please select at least one connection intention.')
            return
        }

        if (!formData.interested_in) {
            setErrorMessage('Please select who you are interested in meeting.')
            return
        }

        if (!selectedCountry || !formData.country) {
            setErrorMessage('Please select a valid country.')
            return
        }

        if (!formData.city || !cities.includes(formData.city)) {
            setErrorMessage('Please select a valid city.')
            return
        }

        if (photos.length < MIN_PHOTOS) {
            setErrorMessage('Your profile must have at least 2 photos before you can save changes.')
            return
        }

        if (photos.length > MAX_PHOTOS) {
            setErrorMessage('You can have a maximum of 6 profile photos.')
            return
        }

        for (const photo of photos) {
            if (photo.file) {
                const validationError = validatePhoto(photo.file)

                if (validationError) {
                    setErrorMessage(validationError)
                    return
                }
            } else if (!photo.storagePath) {
                setErrorMessage('One of your photos is unavailable. Please replace it before saving.')
                return
            }
        }

        setSaving(true)

        const uploadedPaths = []
        const uploadedPathByPhoto = new Map()

        let photoRowsUpdated = false
        let profileUpdated = false

        try {
            // Upload only new or replaced photos.
            for (const photo of photos) {
                if (!photo.file) continue

                const safeFileName = photo.file.name
                    .replace(/[^a-zA-Z0-9._-]/g, '-')

                const filePath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName}`

                const { data, error } = await supabase.storage
                    .from('profile-photos')
                    .upload(filePath, photo.file, {
                        contentType: photo.file.type,
                        upsert: false,
                    })

                if (error) {
                    throw new Error(`Photo upload failed: ${error.message}`)
                }

                uploadedPaths.push(data.path)
                uploadedPathByPhoto.set(photo, data.path)
            }

            // Build the final photo list in the exact displayed order.
            const newPhotoRows = photos.map((photo, index) => ({
                profile_id: user.id,
                storage_path: photo.file
                    ? uploadedPathByPhoto.get(photo)
                    : photo.storagePath,
                display_order: index,
            }))

            if (newPhotoRows.some(photo => !photo.storage_path)) {
                throw new Error('A profile photo could not be saved. Please try again.')
            }

            const primaryPhotoPath = newPhotoRows[0].storage_path

            // Replace photo metadata with the new order.
            const { error: deleteRowsError } = await supabase
                .from('profile_photos')
                .delete()
                .eq('profile_id', user.id)

            if (deleteRowsError) {
                throw new Error(`Could not update your photo list: ${deleteRowsError.message}`)
            }

            photoRowsUpdated = true

            const { error: insertRowsError } = await supabase
                .from('profile_photos')
                .insert(newPhotoRows)

            if (insertRowsError) {
                throw new Error(`Could not save your photo list: ${insertRowsError.message}`)
            }

            // Update public profile information. Date of birth is excluded.
            const { error: profileError } = await supabase
                .from('profiles')
                .update({
                    display_name: formData.display_name.trim(),
                    gender: formData.gender,
                    interested_in: formData.interested_in,
                    connection_intentions: formData.connection_intentions,
                    bio: formData.bio.trim(),
                    country: formData.country,
                    city: formData.city,
                    profile_photo_path: primaryPhotoPath,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', user.id)

            if (profileError) {
                throw new Error(profileError.message)
            }

            profileUpdated = true

            // Save date of birth privately.
            const { error: privateError } = await supabase
                .from('profile_private_details')
                .upsert({
                    profile_id: user.id,
                    date_of_birth: formData.date_of_birth,
                    updated_at: new Date().toISOString(),
                }, {
                    onConflict: 'profile_id',
                })

            if (privateError) {
                throw new Error(`Your private date of birth could not be saved: ${privateError.message}`)
            }

            // Remove old files only after all database updates succeed.
            const newPaths = newPhotoRows.map(photo => photo.storage_path)

            const oldPaths = originalPhotoRows.length > 0
                ? originalPhotoRows.map(photo => photo.storage_path)
                : originalProfile.profile_photo_path
                    ? [originalProfile.profile_photo_path]
                    : []

            const pathsToRemove = [...new Set(oldPaths)]
                .filter(path => !newPaths.includes(path))

            if (pathsToRemove.length > 0) {
                const { error: cleanupError } = await supabase.storage
                    .from('profile-photos')
                    .remove(pathsToRemove)

                if (cleanupError) {
                    console.error('Old photos could not be removed:', cleanupError)
                }
            }

            // Refresh signed URLs for the saved photos.
            const refreshedPhotos = await Promise.all(
                newPhotoRows.map(async (photo, index) => {
                    const { data, error } = await supabase.storage
                        .from('profile-photos')
                        .createSignedUrl(photo.storage_path, 3600)

                    return {
                        id: null,
                        storagePath: photo.storage_path,
                        displayOrder: index,
                        previewUrl: error ? '' : data?.signedUrl || '',
                        file: null,
                    }
                })
            )

            photos.forEach(photo => revokePhotoPreview(photo))

            setPhotos(refreshedPhotos)

            setOriginalPhotoRows(newPhotoRows.map((photo, index) => ({
                id: null,
                storage_path: photo.storage_path,
                display_order: index,
            })))

            setOriginalProfile(previous => ({
                ...previous,
                display_name: formData.display_name.trim(),
                gender: formData.gender,
                interested_in: formData.interested_in,
                connection_intentions: formData.connection_intentions,
                bio: formData.bio.trim(),
                country: formData.country,
                city: formData.city,
                profile_photo_path: primaryPhotoPath,
            }))

            setSuccessMessage('Your profile has been updated successfully.')
        } catch (error) {
            console.error('Profile save error:', error)

            // Best-effort rollback of database changes.
            if (profileUpdated) {
                const { error: rollbackProfileError } = await supabase
                    .from('profiles')
                    .update({
                        display_name: originalProfile.display_name,
                        gender: originalProfile.gender,
                        interested_in: originalProfile.interested_in,
                        connection_intentions: originalProfile.connection_intentions,
                        bio: originalProfile.bio,
                        country: originalProfile.country,
                        city: originalProfile.city,
                        profile_photo_path: originalProfile.profile_photo_path,
                    })
                    .eq('id', user.id)

                if (rollbackProfileError) {
                    console.error('Could not restore previous profile:', rollbackProfileError)
                }
            }

            if (photoRowsUpdated) {
                await restorePhotoRows(originalPhotoRows, user.id)
            }

            await removeUploadedFiles(uploadedPaths)

            setErrorMessage(
                error.message || 'We could not save your profile. Please try again.'
            )
        } finally {
            setSaving(false)
        }
    }

    if (loading) {
        return (
            <main className="edit-loading">
                Loading your profile...
            </main>
        )
    }

    return (
        <main className="edit-profile">
            <style>{`
                .edit-profile {
                    --edit-bg: #F5F0E8;
                    --edit-card: #fffdf9;
                    --edit-text: #252323;
                    --edit-muted: #817970;
                    --edit-border: #e9dfd2;
                    --edit-accent: #793D4D;
                    --edit-input: #ffffff;

                    min-height: 100vh;
                    background: var(--edit-bg);
                    color: var(--edit-text);
                    font-family: Arial, sans-serif;
                    padding-bottom: 70px;
                }

                .edit-loading {
                    min-height: 100vh;
                    display: grid;
                    place-items: center;
                    background: #F5F0E8;
                    color: #793D4D;
                    font-family: Arial, sans-serif;
                }

                html[data-theme="dark"] .edit-profile {
                    --edit-bg: #181617;
                    --edit-card: #292326;
                    --edit-text: #F3ECE8;
                    --edit-muted: #BDB2B0;
                    --edit-border: #403538;
                    --edit-accent: #D49AA8;
                    --edit-input: #211D1F;
                }

                html[data-theme="dark"] .edit-loading {
                    background: #181617;
                    color: #D49AA8;
                }

                html[data-theme="dark"] .edit-intention.selected {
                    background: rgba(212, 154, 168, 0.12);
                }

                html[data-theme="dark"] .edit-error {
                    background: #402426;
                    color: #F1B5B5;
                }

                html[data-theme="dark"] .edit-success {
                    background: #23392B;
                    color: #B5E0BD;
                }

                .edit-profile * {
                    box-sizing: border-box;
                }

                .edit-navbar {
                    height: 82px;
                    padding: 0 7%;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    border-bottom: 1px solid var(--edit-border);
                }

                .edit-logo {
                    color: var(--edit-accent);
                    text-decoration: none;
                    font-family: Georgia, serif;
                    font-size: 29px;
                    letter-spacing: 4px;
                    font-weight: bold;
                }

                .edit-back {
                    color: var(--edit-accent);
                    text-decoration: none;
                    font-size: 13px;
                }

                .edit-container {
                    max-width: 750px;
                    margin: 55px auto;
                    padding: 0 25px;
                }

                .edit-heading {
                    margin-bottom: 32px;
                }

                .edit-eyebrow {
                    color: var(--edit-accent);
                    font-size: 11px;
                    font-weight: bold;
                    letter-spacing: 3px;
                    margin-bottom: 15px;
                }

                .edit-heading h1 {
                    font-family: Georgia, serif;
                    font-size: 40px;
                    font-weight: normal;
                    margin: 0 0 12px;
                }

                .edit-heading p {
                    color: var(--edit-muted);
                    font-size: 14px;
                    line-height: 1.7;
                }

                .edit-card {
                    background: var(--edit-card);
                    border: 1px solid var(--edit-border);
                    border-radius: 8px;
                    padding: 32px;
                }

                .edit-section {
                    padding-bottom: 25px;
                    margin-bottom: 25px;
                    border-bottom: 1px solid var(--edit-border);
                }

                .edit-section:last-of-type {
                    border-bottom: none;
                    margin-bottom: 0;
                }

                .edit-section h2 {
                    font-family: Georgia, serif;
                    font-size: 23px;
                    font-weight: normal;
                    margin: 0 0 9px;
                }

                .edit-section-description {
                    color: var(--edit-muted);
                    font-size: 13px;
                    line-height: 1.7;
                    margin-bottom: 22px;
                }

                .edit-field {
                    margin-bottom: 20px;
                }

                .edit-field:last-child {
                    margin-bottom: 0;
                }

                .edit-field label {
                    display: block;
                    font-size: 13px;
                    font-weight: bold;
                    margin-bottom: 9px;
                }

                .edit-field input,
                .edit-field select,
                .edit-field textarea {
                    width: 100%;
                    padding: 14px;
                    border: 1px solid var(--edit-border);
                    border-radius: 4px;
                    background: var(--edit-input);
                    color: var(--edit-text);
                    font-family: Arial, sans-serif;
                    font-size: 14px;
                    outline: none;
                }

                .edit-field input:focus,
                .edit-field select:focus,
                .edit-field textarea:focus {
                    border-color: var(--edit-accent);
                }

                .edit-field textarea {
                    min-height: 125px;
                    resize: vertical;
                    line-height: 1.6;
                }

                .edit-field small {
                    display: block;
                    color: var(--edit-muted);
                    font-size: 11px;
                    margin-top: 7px;
                    line-height: 1.6;
                }

                .edit-intentions {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 10px;
                }

                .edit-intention {
                    padding: 12px 20px;
                    border: 1px solid var(--edit-border);
                    border-radius: 4px;
                    background: var(--edit-input);
                    color: var(--edit-text);
                    cursor: pointer;
                    font-size: 13px;
                }

                .edit-intention.selected {
                    border-color: var(--edit-accent);
                    background: rgba(121, 61, 77, 0.10);
                    color: var(--edit-accent);
                }

                .edit-photo-grid {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 15px;
                }

                .edit-photo-item {
                    min-width: 0;
                    text-align: center;
                }

                .edit-photo-preview {
                    position: relative;
                    width: 100%;
                    aspect-ratio: 1;
                    border-radius: 7px;
                    border: 1px solid var(--edit-border);
                    background: var(--edit-bg);
                    overflow: hidden;
                    margin-bottom: 10px;
                }

                .edit-photo-preview img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    display: block;
                }

                .edit-photo-placeholder {
                    height: 100%;
                    display: grid;
                    place-items: center;
                    color: var(--edit-accent);
                    font-family: Georgia, serif;
                    font-size: 42px;
                }

                .edit-primary-label {
                    display: inline-block;
                    margin-bottom: 9px;
                    color: var(--edit-accent);
                    font-size: 10px;
                    font-weight: bold;
                    letter-spacing: 1px;
                    text-transform: uppercase;
                }

                .edit-photo-controls {
                    display: flex;
                    justify-content: center;
                    flex-wrap: wrap;
                    gap: 6px;
                }

                .edit-photo-controls button {
                    padding: 7px 9px;
                    border: 1px solid var(--edit-border);
                    border-radius: 4px;
                    background: transparent;
                    color: var(--edit-text);
                    cursor: pointer;
                    font-size: 11px;
                }

                .edit-photo-controls button:disabled {
                    opacity: 0.35;
                    cursor: not-allowed;
                }

                .edit-photo-controls .edit-remove-button {
                    color: #bd6666;
                    border-color: #bd6666;
                }

                .edit-photo-controls .edit-replace-button {
                    color: var(--edit-accent);
                    border-color: var(--edit-accent);
                }

                .edit-add-photo {
                    display: inline-block;
                    margin-top: 18px;
                    padding: 12px 18px;
                    border: 1px solid var(--edit-accent);
                    border-radius: 4px;
                    background: var(--edit-accent);
                    color: white;
                    cursor: pointer;
                    font-size: 13px;
                }

                .edit-add-photo:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                .edit-photo-help {
                    color: var(--edit-muted);
                    font-size: 12px;
                    line-height: 1.7;
                    margin-top: 12px;
                }

                .edit-error,
                .edit-success {
                    padding: 13px;
                    border-radius: 4px;
                    font-size: 13px;
                    line-height: 1.6;
                    margin-top: 20px;
                }

                .edit-error {
                    background: #faeeee;
                    color: #a13c3c;
                }

                .edit-success {
                    background: #edf5ed;
                    color: #356b3b;
                }

                .edit-actions {
                    display: flex;
                    gap: 12px;
                    margin-top: 28px;
                }

                .edit-save,
                .edit-cancel {
                    flex: 1;
                    padding: 15px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 13px;
                    text-align: center;
                    text-decoration: none;
                }

                .edit-save {
                    background: var(--edit-accent);
                    border: 1px solid var(--edit-accent);
                    color: white;
                }

                .edit-save:hover {
                    opacity: 0.9;
                }

                .edit-cancel {
                    background: transparent;
                    border: 1px solid var(--edit-border);
                    color: var(--edit-accent);
                }

                .edit-save:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }

                @media (max-width: 600px) {
                    .edit-navbar {
                        padding: 0 5%;
                        height: 72px;
                    }

                    .edit-logo {
                        font-size: 24px;
                    }

                    .edit-container {
                        margin-top: 40px;
                    }

                    .edit-heading h1 {
                        font-size: 34px;
                    }

                    .edit-card {
                        padding: 23px;
                    }

                    .edit-photo-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                }
            `}</style>

            <nav className="edit-navbar">
                <Link to="/" className="edit-logo">KAYTOW</Link>

                <Link to="/settings" className="edit-back">
                    ← Back to settings
                </Link>
            </nav>

            <section className="edit-container">
                <div className="edit-heading">
                    <div className="edit-eyebrow">YOUR PROFILE</div>
                    <h1>Edit your profile.</h1>
                    <p>
                        Keep your information up to date.
                        Changes you save will update your KAYTOW profile.
                    </p>
                </div>

                <form className="edit-card" onSubmit={handleSave}>
                    <section className="edit-section">
                        <h2>About you</h2>
                        <p className="edit-section-description">
                            Your basic profile information.
                        </p>

                        <div className="edit-field">
                            <label htmlFor="edit-name">Display name</label>
                            <input
                                id="edit-name"
                                type="text"
                                maxLength={40}
                                value={formData.display_name}
                                onChange={event =>
                                    updateField('display_name', event.target.value)
                                }
                                required
                            />
                        </div>

                        <div className="edit-field">
                            <label htmlFor="edit-dob">Date of birth</label>
                            <input
                                id="edit-dob"
                                type="date"
                                min="1900-01-01"
                                max={getTodayDate()}
                                value={formData.date_of_birth}
                                onChange={event =>
                                    updateField('date_of_birth', event.target.value)
                                }
                                required
                            />
                            <small>
                                You must be at least 18 to use KAYTOW.
                                Your date of birth is stored privately and is not
                                shown on your public profile.
                            </small>
                        </div>

                        <div className="edit-field">
                            <label htmlFor="edit-gender">Gender</label>
                            <select
                                id="edit-gender"
                                value={formData.gender}
                                onChange={event =>
                                    updateField('gender', event.target.value)
                                }
                                required
                            >
                                <option value="">Select your gender</option>
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                            </select>
                        </div>
                    </section>

                    <section className="edit-section">
                        <h2>Your intentions</h2>
                        <p className="edit-section-description">
                            Select the connections you're interested in.
                        </p>

                        <div className="edit-intentions">
                            {intentions.map(intention => (
                                <button
                                    key={intention}
                                    type="button"
                                    aria-pressed={formData.connection_intentions.includes(intention)}
                                    className={`edit-intention ${formData.connection_intentions.includes(intention)
                                        ? 'selected'
                                        : ''
                                        }`}
                                    onClick={() => toggleIntention(intention)}
                                >
                                    {intention}
                                </button>
                            ))}
                        </div>
                    </section>

                    <section className="edit-section">
                        <h2>Your preferences</h2>
                        <p className="edit-section-description">
                            Choose who you'd like to meet and where you're based.
                        </p>

                        <div className="edit-field">
                            <label htmlFor="edit-interested">Interested in meeting</label>
                            <select
                                id="edit-interested"
                                value={formData.interested_in}
                                onChange={event =>
                                    updateField('interested_in', event.target.value)
                                }
                                required
                            >
                                <option value="">Choose a preference</option>
                                <option value="Men">Men</option>
                                <option value="Women">Women</option>
                                <option value="Everyone">Everyone</option>
                                <option value="Not sure yet">Not sure yet</option>
                            </select>
                        </div>

                        <div className="edit-field">
                            <label htmlFor="edit-country">Country</label>
                            <select
                                id="edit-country"
                                value={formData.country}
                                onChange={event =>
                                    handleCountryChange(event.target.value)
                                }
                                required
                            >
                                <option value="">Select your country</option>
                                {countries.map(country => (
                                    <option
                                        key={country.isoCode}
                                        value={country.name}
                                    >
                                        {getFlag(country.isoCode)} {country.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="edit-field">
                            <label htmlFor="edit-city">City</label>
                            <select
                                id="edit-city"
                                value={formData.city}
                                onChange={event =>
                                    updateField('city', event.target.value)
                                }
                                disabled={!selectedCountry || cities.length === 0}
                                required
                            >
                                <option value="">Select your city</option>
                                {cities.map((city, index) => (
                                    <option key={`${city}-${index}`} value={city}>
                                        {city}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </section>

                    <section className="edit-section">
                        <h2>Your introduction</h2>
                        <p className="edit-section-description">
                            Tell people a little about yourself.
                        </p>

                        <div className="edit-field">
                            <label htmlFor="edit-bio">About me</label>
                            <textarea
                                id="edit-bio"
                                maxLength={500}
                                value={formData.bio}
                                placeholder="Share your interests, personality, hobbies or anything you'd like people to know..."
                                onChange={event =>
                                    updateField('bio', event.target.value)
                                }
                            />
                            <small>{formData.bio.length}/500 characters</small>
                        </div>
                    </section>

                    <section className="edit-section">
                        <h2>Your photos</h2>
                        <p className="edit-section-description">
                            Keep at least 2 and up to 6 photos.
                            Replace any photo individually, or leave your existing
                            photos unchanged. Your first photo is your primary photo.
                        </p>

                        <div className="edit-photo-grid">
                            {photos.map((photo, index) => (
                                <div
                                    className="edit-photo-item"
                                    key={photo.storagePath || photo.previewUrl}
                                >
                                    <div className="edit-photo-preview">
                                        {photo.previewUrl ? (
                                            <img
                                                src={photo.previewUrl}
                                                alt={`Profile photo ${index + 1}`}
                                            />
                                        ) : (
                                            <div className="edit-photo-placeholder">
                                                ♡
                                            </div>
                                        )}
                                    </div>

                                    <span className="edit-primary-label">
                                        {index === 0 ? 'Primary photo' : `Photo ${index + 1}`}
                                    </span>

                                    <div className="edit-photo-controls">
                                        <button
                                            type="button"
                                            disabled={index === 0 || saving}
                                            onClick={() => movePhoto(index, -1)}
                                            aria-label={`Move photo ${index + 1} left`}
                                        >
                                            ←
                                        </button>

                                        <button
                                            type="button"
                                            disabled={index === photos.length - 1 || saving}
                                            onClick={() => movePhoto(index, 1)}
                                            aria-label={`Move photo ${index + 1} right`}
                                        >
                                            →
                                        </button>

                                        <button
                                            type="button"
                                            className="edit-replace-button"
                                            disabled={saving}
                                            onClick={() =>
                                                replaceInputRefs.current[index]?.click()
                                            }
                                        >
                                            Replace
                                        </button>

                                        <input
                                            ref={element => {
                                                replaceInputRefs.current[index] = element
                                            }}
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            hidden
                                            disabled={saving}
                                            onChange={event =>
                                                handleReplacePhoto(index, event)
                                            }
                                        />

                                        <button
                                            type="button"
                                            className="edit-remove-button"
                                            disabled={photos.length <= MIN_PHOTOS || saving}
                                            onClick={() => removePhoto(index)}
                                        >
                                            Remove
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <label
                            htmlFor="edit-photos"
                            className="edit-add-photo"
                            style={{
                                opacity: photos.length >= MAX_PHOTOS ? 0.5 : 1,
                                cursor: photos.length >= MAX_PHOTOS ? 'not-allowed' : 'pointer',
                            }}
                        >
                            Add photos ({photos.length}/{MAX_PHOTOS})
                        </label>

                        <input
                            ref={fileInputRef}
                            id="edit-photos"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            onChange={handlePhotoChange}
                            disabled={photos.length >= MAX_PHOTOS || saving}
                            hidden
                        />

                        <p className="edit-photo-help">
                            JPEG, PNG or WebP. Maximum 5 MB per photo.
                            You need at least 2 photos and can have up to 6.
                            You can save other profile changes without replacing
                            your existing photos.
                        </p>
                    </section>

                    {errorMessage && (
                        <p className="edit-error" role="alert">
                            {errorMessage}
                        </p>
                    )}

                    {successMessage && (
                        <p className="edit-success" role="status">
                            {successMessage}
                        </p>
                    )}

                    <div className="edit-actions">
                        <Link to="/settings" className="edit-cancel">
                            Cancel
                        </Link>

                        <button
                            type="submit"
                            className="edit-save"
                            disabled={saving || photos.length < MIN_PHOTOS}
                        >
                            {saving ? 'Saving changes...' : 'Save changes'}
                        </button>
                    </div>
                </form>
            </section>
        </main>
    )
}

export default EditProfile
