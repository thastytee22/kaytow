
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Country, City } from 'country-state-city'
import { supabase } from '../supabaseClient'

const intentions = ['Love', 'Dating', 'Friendship']
const MAX_PHOTO_SIZE = 5 * 1024 * 1024
const MAX_PHOTOS = 6
const MIN_PHOTOS = 2
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const countries = Country.getAllCountries().sort((a, b) =>
    a.name.localeCompare(b.name)
)

function getLocalDateString() {
    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, '0')
    const day = String(today.getDate()).padStart(2, '0')

    return `${year}-${month}-${day}`
}

// Convert DD-MM-YYYY into YYYY-MM-DD.
// Invalid dates return an empty string.
function parseDateOfBirth(value) {
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value)

    if (!match) return ''

    const day = Number(match[1])
    const month = Number(match[2])
    const year = Number(match[3])

    const date = new Date(year, month - 1, day)

    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return ''
    }

    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// Convert the database format YYYY-MM-DD into DD-MM-YYYY.
function formatDateOfBirth(value) {
    if (!value) return ''

    const [year, month, day] = value.split('-')

    if (!year || !month || !day) return ''

    return `${day}-${month}-${year}`
}

// Add hyphens automatically while the user types.
function formatDateInput(value) {
    const digits = value.replace(/\D/g, '').slice(0, 8)

    if (digits.length <= 2) {
        return digits
    }

    if (digits.length <= 4) {
        return `${digits.slice(0, 2)}-${digits.slice(2)}`
    }

    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`
}

function getAge(dateOfBirth) {
    if (!dateOfBirth) return null

    const [year, month, day] = dateOfBirth.split('-').map(Number)
    const today = new Date()

    let age = today.getFullYear() - year

    const birthdayHasPassed =
        today.getMonth() + 1 > month ||
        (today.getMonth() + 1 === month && today.getDate() >= day)

    if (!birthdayHasPassed) age -= 1

    return age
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

function ProfileSetup() {
    const navigate = useNavigate()

    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [signingOut, setSigningOut] = useState(false)
    const [step, setStep] = useState(1)
    const [errorMessage, setErrorMessage] = useState('')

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
    const photosRef = useRef([])

    useEffect(() => {
        photosRef.current = photos
    }, [photos])

    useEffect(() => {
        return () => {
            photosRef.current.forEach(photo => {
                if (photo.file && photo.previewUrl) {
                    URL.revokeObjectURL(photo.previewUrl)
                }
            })
        }
    }, [])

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
        async function loadProfile() {
            const {
                data: { user },
                error: authError,
            } = await supabase.auth.getUser()

            if (authError || !user) {
                navigate('/login', { replace: true })
                return
            }

            setUser(user)

            const { data: profile, error: profileError } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', user.id)
                .maybeSingle()

            if (profileError) {
                setErrorMessage(profileError.message)
                setLoading(false)
                return
            }

            if (profile) {
                setFormData(previous => ({
                    ...previous,
                    display_name: profile.display_name || '',
                    gender: normalizeGender(profile.gender),
                    interested_in: profile.interested_in || '',
                    connection_intentions: profile.connection_intentions || [],
                    bio: profile.bio || '',
                    country: profile.country || '',
                    city: profile.city || '',
                }))
            }

            const { data: privateDetails, error: privateError } = await supabase
                .from('profile_private_details')
                .select('date_of_birth')
                .eq('profile_id', user.id)
                .maybeSingle()

            if (privateError) {
                setErrorMessage(
                    `Unable to load your private details: ${privateError.message}`
                )
            } else if (privateDetails?.date_of_birth) {
                setFormData(previous => ({
                    ...previous,
                    date_of_birth: formatDateOfBirth(
                        privateDetails.date_of_birth
                    ),
                }))
            }

            const { data: photoRecords, error: photosError } = await supabase
                .from('profile_photos')
                .select('id, storage_path, display_order')
                .eq('profile_id', user.id)
                .order('display_order', { ascending: true })

            if (photosError) {
                setErrorMessage(
                    `Unable to load your photos: ${photosError.message}`
                )
                setLoading(false)
                return
            }

            let loadedPhotos = []

            if (photoRecords && photoRecords.length > 0) {
                const signedPhotos = await Promise.all(
                    photoRecords.map(async photo => {
                        const { data, error } = await supabase.storage
                            .from('profile-photos')
                            .createSignedUrl(photo.storage_path, 3600)

                        if (error || !data?.signedUrl) {
                            return null
                        }

                        return {
                            id: photo.id,
                            path: photo.storage_path,
                            previewUrl: data.signedUrl,
                            file: null,
                        }
                    })
                )

                loadedPhotos = signedPhotos.filter(Boolean)
            } else if (profile?.profile_photo_path) {
                const { data, error } = await supabase.storage
                    .from('profile-photos')
                    .createSignedUrl(profile.profile_photo_path, 3600)

                if (!error && data?.signedUrl) {
                    loadedPhotos = [{
                        path: profile.profile_photo_path,
                        previewUrl: data.signedUrl,
                        file: null,
                    }]
                }
            }

            setPhotos(loadedPhotos)
            setLoading(false)
        }

        loadProfile()
    }, [navigate])

    function updateField(field, value) {
        setFormData(previous => ({
            ...previous,
            [field]: value,
        }))
    }

    function handleCountryChange(countryName) {
        setFormData(previous => ({
            ...previous,
            country: countryName,
            city: '',
        }))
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
    }

    function handlePhotoFiles(event) {
        const files = Array.from(event.target.files || [])

        if (files.length === 0) return

        setErrorMessage('')

        const availableSlots = MAX_PHOTOS - photos.length

        if (files.length > availableSlots) {
            setErrorMessage(
                `You can add only ${availableSlots} more photo${availableSlots === 1 ? '' : 's'}. Maximum is ${MAX_PHOTOS}.`
            )
            event.target.value = ''
            return
        }

        const newPhotos = []

        for (const file of files) {
            if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
                setErrorMessage(
                    'Please choose JPEG, PNG or WebP images only.'
                )
                event.target.value = ''
                return
            }

            if (file.size > MAX_PHOTO_SIZE) {
                setErrorMessage(
                    'Each photo must be 5 MB or smaller.'
                )
                event.target.value = ''
                return
            }

            newPhotos.push({
                file,
                path: null,
                previewUrl: URL.createObjectURL(file),
            })
        }

        setPhotos(previous => [...previous, ...newPhotos])
        event.target.value = ''
    }

    function removePhoto(index) {
        if (photos.length <= MIN_PHOTOS) {
            setErrorMessage('Your profile must have at least two photos.')
            return
        }

        const photo = photos[index]

        if (photo?.file && photo.previewUrl) {
            URL.revokeObjectURL(photo.previewUrl)
        }

        setPhotos(previous =>
            previous.filter((_, photoIndex) => photoIndex !== index)
        )

        setErrorMessage('')
    }

    function movePhoto(index, direction) {
        const targetIndex = index + direction

        if (targetIndex < 0 || targetIndex >= photos.length) return

        setPhotos(previous => {
            const updated = [...previous]
            const temporary = updated[index]

            updated[index] = updated[targetIndex]
            updated[targetIndex] = temporary

            return updated
        })

        setErrorMessage('')
    }

    function validateStep() {
        setErrorMessage('')

        if (step === 1) {
            if (!formData.display_name.trim()) {
                setErrorMessage('Please enter your display name.')
                return false
            }

            if (!formData.date_of_birth) {
                setErrorMessage('Please enter your date of birth.')
                return false
            }

            const dateOfBirthISO = parseDateOfBirth(
                formData.date_of_birth
            )

            if (!dateOfBirthISO) {
                setErrorMessage(
                    'Please enter a valid date in DD-MM-YYYY format.'
                )
                return false
            }

            const age = getAge(dateOfBirthISO)

            if (
                dateOfBirthISO > getLocalDateString() ||
                dateOfBirthISO < '1900-01-01'
            ) {
                setErrorMessage('Please enter a valid date of birth.')
                return false
            }

            if (age < 18) {
                setErrorMessage(
                    'You must be at least 18 years old to use VELORA.'
                )
                return false
            }

            if (!['Male', 'Female'].includes(formData.gender)) {
                setErrorMessage('Please select your gender.')
                return false
            }
        }

        if (step === 2 && formData.connection_intentions.length === 0) {
            setErrorMessage(
                'Please select at least one connection intention.'
            )
            return false
        }

        if (step === 3) {
            if (!formData.interested_in) {
                setErrorMessage(
                    'Please select who you are interested in meeting.'
                )
                return false
            }

            if (!formData.country || !selectedCountry) {
                setErrorMessage('Please select a valid country.')
                return false
            }

            if (!formData.city || !cities.includes(formData.city)) {
                setErrorMessage('Please select a city.')
                return false
            }
        }

        if (step === 5 && photos.length < MIN_PHOTOS) {
            setErrorMessage(
                'Please add at least two profile photos before continuing.'
            )
            return false
        }

        if (step === 5 && photos.length > MAX_PHOTOS) {
            setErrorMessage('You can have a maximum of six photos.')
            return false
        }

        return true
    }

    function nextStep() {
        if (validateStep()) {
            setStep(previous => Math.min(previous + 1, 5))
            setErrorMessage('')
        }
    }

    function previousStep() {
        setStep(previous => Math.max(previous - 1, 1))
        setErrorMessage('')
    }

    async function handleSignOut() {
        setSigningOut(true)
        setErrorMessage('')

        const { error } = await supabase.auth.signOut()

        if (error) {
            setErrorMessage('Unable to sign out. Please try again.')
            setSigningOut(false)
            return
        }

        navigate('/login', { replace: true })
    }

    async function handleSubmit(event) {
        event.preventDefault()

        if (!validateStep()) return

        if (!user) {
            setErrorMessage('Your session has expired. Please log in again.')
            return
        }

        setSaving(true)
        setErrorMessage('')

        const uploadedPaths = []
        let finalPhotos = []

        try {
            const dateOfBirthISO = parseDateOfBirth(
                formData.date_of_birth
            )

            // Keep the existing profile row available for the private details FK.
            const { error: profileError } = await supabase
                .from('profiles')
                .upsert({
                    id: user.id,
                    display_name: formData.display_name.trim(),
                    gender: formData.gender,
                    interested_in: formData.interested_in,
                    connection_intentions: formData.connection_intentions,
                    bio: formData.bio.trim(),
                    country: formData.country,
                    city: formData.city,
                    updated_at: new Date().toISOString(),
                }, {
                    onConflict: 'id',
                })

            if (profileError) throw profileError

            // Save the date in the database's existing YYYY-MM-DD format.
            const { error: privateError } = await supabase
                .from('profile_private_details')
                .upsert({
                    profile_id: user.id,
                    date_of_birth: dateOfBirthISO,
                    updated_at: new Date().toISOString(),
                }, {
                    onConflict: 'profile_id',
                })

            if (privateError) throw privateError

            // Upload newly selected photos.
            for (const photo of photos) {
                if (photo.file) {
                    const safeFileName = photo.file.name
                        .replace(/[^a-zA-Z0-9._-]/g, '-')

                    const filePath =
                        `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeFileName}`

                    const { data, error } = await supabase.storage
                        .from('profile-photos')
                        .upload(filePath, photo.file, {
                            contentType: photo.file.type,
                            upsert: false,
                        })

                    if (error) throw error

                    uploadedPaths.push(data.path)

                    finalPhotos.push({
                        path: data.path,
                    })
                } else {
                    finalPhotos.push({
                        path: photo.path,
                    })
                }
            }

            if (
                finalPhotos.length < MIN_PHOTOS ||
                finalPhotos.length > MAX_PHOTOS
            ) {
                throw new Error(
                    'Your profile must have between two and six photos.'
                )
            }

            // Remember existing photo records in case a database write fails.
            const { data: oldRecords, error: oldRecordsError } = await supabase
                .from('profile_photos')
                .select('profile_id, storage_path, display_order')
                .eq('profile_id', user.id)

            if (oldRecordsError) throw oldRecordsError

            const oldPrimaryPath = photos.find(photo => photo.path)?.path || null

            // Replace the user's photo metadata with the final ordered list.
            const { error: deleteRecordsError } = await supabase
                .from('profile_photos')
                .delete()
                .eq('profile_id', user.id)

            if (deleteRecordsError) throw deleteRecordsError

            const newRecords = finalPhotos.map((photo, index) => ({
                profile_id: user.id,
                storage_path: photo.path,
                display_order: index,
            }))

            const { error: insertRecordsError } = await supabase
                .from('profile_photos')
                .insert(newRecords)

            if (insertRecordsError) {
                if (oldRecords?.length) {
                    await supabase
                        .from('profile_photos')
                        .insert(oldRecords)
                }

                throw insertRecordsError
            }

            // Keep the legacy column synchronized with the primary photo.
            const primaryPath = finalPhotos[0].path

            const { error: primaryError } = await supabase
                .from('profiles')
                .update({
                    profile_photo_path: primaryPath,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', user.id)

            if (primaryError) {
                await supabase
                    .from('profile_photos')
                    .delete()
                    .eq('profile_id', user.id)

                if (oldRecords?.length) {
                    await supabase
                        .from('profile_photos')
                        .insert(oldRecords)
                }

                await supabase
                    .from('profiles')
                    .update({
                        profile_photo_path: oldPrimaryPath,
                    })
                    .eq('id', user.id)

                throw primaryError
            }

            // Remove old storage files that are no longer being used.
            const finalPaths = new Set(finalPhotos.map(photo => photo.path))

            const removedPaths = (oldRecords || [])
                .map(record => record.storage_path)
                .filter(path => !finalPaths.has(path))

            if (removedPaths.length > 0) {
                const { error: removalError } = await supabase.storage
                    .from('profile-photos')
                    .remove(removedPaths)

                if (removalError) {
                    console.error(
                        'Some old photos could not be removed:',
                        removalError.message
                    )
                }
            }

            setSaving(false)
            navigate('/dashboard', { replace: true })
        } catch (error) {
            if (uploadedPaths.length > 0) {
                await supabase.storage
                    .from('profile-photos')
                    .remove(uploadedPaths)
            }

            setSaving(false)
            setErrorMessage(
                error.message || 'Something went wrong while saving your profile.'
            )
        }
    }

    if (loading) {
        return (
            <main className="profile-loading">
                Preparing your profile...
            </main>
        )
    }

    const steps = [
        'About you',
        'Your intentions',
        'Your preferences',
        'Your introduction',
        'Your photos',
    ]

    return (
        <main className="profile-setup">
            <style>{`
                .profile-setup {
                    min-height: 100vh;
                    background: #F5F0E8;
                    color: #252323;
                    font-family: Arial, sans-serif;
                    padding: 35px 20px 70px;
                }

                .profile-setup * {
                    box-sizing: border-box;
                }

                .profile-loading {
                    min-height: 100vh;
                    display: grid;
                    place-items: center;
                    background: #F5F0E8;
                    color: #793D4D;
                    font-family: Arial, sans-serif;
                }

                .profile-top {
                    max-width: 900px;
                    margin: 0 auto 55px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                }

                .profile-logo {
                    color: #793D4D;
                    font-family: Georgia, serif;
                    font-size: 29px;
                    font-weight: bold;
                    letter-spacing: 4px;
                    text-decoration: none;
                }

                .profile-exit {
                    color: #793D4D;
                    font-size: 13px;
                    text-decoration: none;
                    background: transparent;
                    border: none;
                    cursor: pointer;
                    font-family: Arial, sans-serif;
                    padding: 8px 0;
                }

                .profile-exit:hover {
                    text-decoration: underline;
                }

                .profile-exit:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }

                .profile-container {
                    max-width: 650px;
                    margin: auto;
                }

                .profile-heading {
                    text-align: center;
                    margin-bottom: 38px;
                }

                .profile-eyebrow {
                    color: #793D4D;
                    font-size: 11px;
                    letter-spacing: 3px;
                    font-weight: bold;
                    margin-bottom: 16px;
                }

                .profile-heading h1 {
                    font-family: Georgia, serif;
                    font-weight: normal;
                    font-size: clamp(32px, 5vw, 43px);
                    margin-bottom: 12px;
                }

                .profile-heading p {
                    color: #817970;
                    font-size: 14px;
                    line-height: 1.7;
                }

                .profile-progress {
                    display: flex;
                    gap: 8px;
                    margin-bottom: 14px;
                }

                .profile-progress span {
                    height: 5px;
                    flex: 1;
                    border-radius: 10px;
                    background: #e3dbd0;
                }

                .profile-progress span.active {
                    background: #793D4D;
                }

                .profile-step-label {
                    color: #817970;
                    font-size: 12px;
                    text-align: right;
                    margin-bottom: 24px;
                }

                .profile-card {
                    background: #fffdf9;
                    border: 1px solid #e9dfd2;
                    border-radius: 8px;
                    padding: 35px;
                }

                .profile-card h2 {
                    font-family: Georgia, serif;
                    font-weight: normal;
                    font-size: 27px;
                    margin-bottom: 10px;
                }

                .profile-card-description {
                    color: #817970;
                    font-size: 13px;
                    line-height: 1.7;
                    margin-bottom: 27px;
                }

                .profile-field {
                    margin-bottom: 22px;
                }

                .profile-field label {
                    display: block;
                    font-size: 13px;
                    font-weight: bold;
                    margin-bottom: 9px;
                }

                .profile-field input,
                .profile-field select,
                .profile-field textarea {
                    width: 100%;
                    padding: 14px;
                    border: 1px solid #ddd3c6;
                    border-radius: 4px;
                    background: white;
                    color: #252323;
                    font-family: Arial, sans-serif;
                    font-size: 14px;
                    outline: none;
                }

                .profile-field input:focus,
                .profile-field select:focus,
                .profile-field textarea:focus {
                    border-color: #793D4D;
                }

                .profile-field textarea {
                    min-height: 125px;
                    resize: vertical;
                    line-height: 1.6;
                }

                .profile-field small {
                    display: block;
                    color: #817970;
                    font-size: 11px;
                    margin-top: 7px;
                    line-height: 1.6;
                }

                .profile-date-input {
                    letter-spacing: 1px;
                    max-width: 100%;
                }

                .profile-choice-grid {
                    display: grid;
                    grid-template-columns: repeat(3, 1fr);
                    gap: 12px;
                }

                .profile-choice {
                    padding: 20px 10px;
                    text-align: center;
                    border: 1px solid #ddd3c6;
                    border-radius: 5px;
                    background: white;
                    color: #252323;
                    cursor: pointer;
                    font-size: 14px;
                    transition: 0.2s;
                }

                .profile-choice:hover,
                .profile-choice.selected {
                    border-color: #793D4D;
                    background: #f8eff0;
                    color: #793D4D;
                }

                .profile-choice-icon {
                    display: block;
                    font-family: Georgia, serif;
                    font-size: 27px;
                    margin-bottom: 10px;
                }

                .profile-error {
                    background: #faeeee;
                    color: #a13c3c;
                    padding: 12px;
                    border-radius: 4px;
                    font-size: 13px;
                    margin-top: 20px;
                    line-height: 1.6;
                }

                .profile-buttons {
                    display: flex;
                    gap: 12px;
                    margin-top: 30px;
                }

                .profile-next,
                .profile-back {
                    flex: 1;
                    padding: 15px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 13px;
                    transition: 0.2s;
                }

                .profile-next {
                    background: #793D4D;
                    border: 1px solid #793D4D;
                    color: white;
                }

                .profile-next:hover {
                    background: #612f3e;
                }

                .profile-back {
                    background: transparent;
                    border: 1px solid #cfc3b7;
                    color: #793D4D;
                }

                .profile-back:hover {
                    background: #f5eee8;
                }

                .profile-next:disabled,
                .profile-back:disabled {
                    opacity: 0.6;
                    cursor: not-allowed;
                }

                .profile-footer {
                    text-align: center;
                    color: #817970;
                    font-size: 12px;
                    margin-top: 28px;
                }

                .profile-photo-grid {
                    display: grid;
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                    gap: 14px;
                    margin: 25px 0;
                }

                .profile-photo-card {
                    min-width: 0;
                    border: 1px solid #e9dfd2;
                    border-radius: 6px;
                    padding: 8px;
                    background: white;
                }

                .profile-photo-image {
                    width: 100%;
                    aspect-ratio: 1;
                    border-radius: 4px;
                    overflow: hidden;
                    background: #f5f0e8;
                }

                .profile-photo-image img {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    display: block;
                }

                .profile-primary-label {
                    display: block;
                    color: #793D4D;
                    font-size: 11px;
                    font-weight: bold;
                    text-align: center;
                    margin: 10px 0;
                }

                .profile-secondary-label {
                    display: block;
                    color: #817970;
                    font-size: 11px;
                    text-align: center;
                    margin: 10px 0;
                }

                .profile-photo-controls {
                    display: flex;
                    justify-content: center;
                    gap: 6px;
                    flex-wrap: wrap;
                }

                .profile-photo-controls button {
                    border: 1px solid #ddd3c6;
                    background: white;
                    color: #793D4D;
                    border-radius: 4px;
                    padding: 6px 8px;
                    cursor: pointer;
                    font-size: 11px;
                }

                .profile-photo-controls button:hover {
                    background: #f8eff0;
                }

                .profile-photo-controls button:disabled {
                    opacity: 0.4;
                    cursor: not-allowed;
                }

                .profile-photo-add {
                    display: block;
                    width: 100%;
                    padding: 15px;
                    border: 1px dashed #b9a5a0;
                    border-radius: 5px;
                    background: #fffdf9;
                    color: #793D4D;
                    text-align: center;
                    cursor: pointer;
                    font-size: 13px;
                }

                .profile-photo-add:hover {
                    background: #f8eff0;
                }

                .profile-photo-add.disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                .profile-photo-help {
                    color: #817970;
                    font-size: 12px;
                    line-height: 1.7;
                    margin-top: 15px;
                }

                @media (max-width: 550px) {
                    .profile-setup {
                        padding: 25px 15px 50px;
                    }

                    .profile-top {
                        margin-bottom: 40px;
                    }

                    .profile-card {
                        padding: 25px 20px;
                    }

                    .profile-choice-grid {
                        grid-template-columns: 1fr;
                    }

                    .profile-choice {
                        padding: 15px;
                    }

                    .profile-photo-grid {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                        gap: 10px;
                    }
                }
            `}</style>

            <header className="profile-top">
                <a href="/" className="profile-logo">
                    VELORA
                </a>

                <button
                    type="button"
                    className="profile-exit"
                    onClick={handleSignOut}
                    disabled={signingOut || saving}
                >
                    {signingOut ? 'Signing out...' : 'Sign out'}
                </button>
            </header>

            <section className="profile-container">
                <div className="profile-heading">
                    <div className="profile-eyebrow">
                        YOUR STORY STARTS HERE
                    </div>

                    <h1>Let's get to know you.</h1>

                    <p>
                        Create your profile and help others
                        discover the person behind the connection.
                    </p>
                </div>

                <div className="profile-progress">
                    {[1, 2, 3, 4, 5].map(number => (
                        <span
                            key={number}
                            className={step >= number ? 'active' : ''}
                        />
                    ))}
                </div>

                <div className="profile-step-label">
                    Step {step} of 5 — {steps[step - 1]}
                </div>

                <form className="profile-card" onSubmit={handleSubmit}>
                    {step === 1 && (
                        <>
                            <h2>About you.</h2>

                            <p className="profile-card-description">
                                Let's start with the basics. Tell us
                                what you'd like people to call you.
                            </p>

                            <div className="profile-field">
                                <label htmlFor="displayName">Display name</label>

                                <input
                                    id="displayName"
                                    type="text"
                                    placeholder="What should we call you?"
                                    maxLength={40}
                                    value={formData.display_name}
                                    onChange={event =>
                                        updateField('display_name', event.target.value)
                                    }
                                    required
                                />
                            </div>

                            <div className="profile-field">
                                <label htmlFor="dateOfBirth">
                                    Date of birth
                                </label>

                                <input
                                    id="dateOfBirth"
                                    className="profile-date-input"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="bday"
                                    placeholder="DD-MM-YYYY"
                                    maxLength={10}
                                    value={formData.date_of_birth}
                                    onChange={event =>
                                        updateField(
                                            'date_of_birth',
                                            formatDateInput(event.target.value)
                                        )
                                    }
                                    required
                                />

                                <small>
                                    Enter your date of birth in DD-MM-YYYY format.
                                    You must be 18 or older to join VELORA.
                                    Your date of birth is private and will not
                                    appear on your public profile.
                                </small>
                            </div>

                            <div className="profile-field">
                                <label htmlFor="gender">Gender</label>

                                <select
                                    id="gender"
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
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <h2>What brings you here?</h2>

                            <p className="profile-card-description">
                                VELORA welcomes different kinds of connections.
                                Select everything you're interested in.
                            </p>

                            <div className="profile-choice-grid">
                                {intentions.map(intention => (
                                    <button
                                        key={intention}
                                        type="button"
                                        className={`profile-choice ${formData.connection_intentions.includes(intention)
                                            ? 'selected'
                                            : ''
                                            }`}
                                        onClick={() => toggleIntention(intention)}
                                    >
                                        <span className="profile-choice-icon">
                                            {intention === 'Love' ? '♡' :
                                                intention === 'Dating' ? '✧' : '∞'}
                                        </span>

                                        {intention}
                                    </button>
                                ))}
                            </div>

                            <p
                                className="profile-card-description"
                                style={{ marginTop: 20, marginBottom: 0 }}
                            >
                                You can select one, two or all three.
                                Your intentions can be changed later.
                            </p>
                        </>
                    )}

                    {step === 3 && (
                        <>
                            <h2>Who would you like to meet?</h2>

                            <p className="profile-card-description">
                                Choose your discovery preference and
                                tell us where you're based.
                            </p>

                            <div className="profile-field">
                                <label htmlFor="interestedIn">
                                    I'm interested in meeting
                                </label>

                                <select
                                    id="interestedIn"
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

                                <small>
                                    This is separate from your gender.
                                </small>
                            </div>

                            <div className="profile-field">
                                <label htmlFor="country">Country</label>

                                <select
                                    id="country"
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

                            <div className="profile-field">
                                <label htmlFor="city">City</label>

                                <select
                                    id="city"
                                    value={formData.city}
                                    onChange={event =>
                                        updateField('city', event.target.value)
                                    }
                                    disabled={!selectedCountry || cities.length === 0}
                                    required
                                >
                                    <option value="">
                                        {!selectedCountry
                                            ? 'Select a country first'
                                            : cities.length === 0
                                                ? 'No cities available'
                                                : 'Select your city'}
                                    </option>

                                    {cities.map((city, index) => (
                                        <option key={`${city}-${index}`} value={city}>
                                            {city}
                                        </option>
                                    ))}
                                </select>

                                <small>
                                    Choose your country first to see its available cities.
                                </small>
                            </div>
                        </>
                    )}

                    {step === 4 && (
                        <>
                            <h2>Tell your story.</h2>

                            <p className="profile-card-description">
                                Give people a little introduction to who
                                you are. Keep it natural and make it yours.
                            </p>

                            <div className="profile-field">
                                <label htmlFor="bio">About me</label>

                                <textarea
                                    id="bio"
                                    placeholder="Share your interests, personality, hobbies or anything you'd like people to know..."
                                    maxLength={500}
                                    value={formData.bio}
                                    onChange={event =>
                                        updateField('bio', event.target.value)
                                    }
                                />

                                <small>
                                    {formData.bio.length}/500 characters
                                </small>
                            </div>

                            <div className="profile-card-description">
                                <strong>Your profile summary</strong>

                                <p style={{ marginTop: 12 }}>
                                    Name: {formData.display_name}
                                </p>

                                <p>Gender: {formData.gender}</p>
                                <p>
                                    Intentions: {formData.connection_intentions.join(', ')}
                                </p>
                                <p>Interested in: {formData.interested_in}</p>
                                <p>Location: {formData.city}, {formData.country}</p>

                                <p style={{ marginTop: 12 }}>
                                    Your date of birth is private and is not
                                    included in this summary.
                                </p>
                            </div>
                        </>
                    )}

                    {step === 5 && (
                        <>
                            <h2>Add your profile photos.</h2>

                            <p className="profile-card-description">
                                Choose at least two photos that represent you.
                                Your first photo will be your primary profile photo.
                            </p>

                            <div className="profile-photo-grid">
                                {photos.map((photo, index) => (
                                    <div
                                        className="profile-photo-card"
                                        key={photo.id || photo.previewUrl}
                                    >
                                        <div className="profile-photo-image">
                                            <img
                                                src={photo.previewUrl}
                                                alt={`Profile photo ${index + 1}`}
                                            />
                                        </div>

                                        {index === 0 ? (
                                            <span className="profile-primary-label">
                                                Primary photo
                                            </span>
                                        ) : (
                                            <span className="profile-secondary-label">
                                                Photo {index + 1}
                                            </span>
                                        )}

                                        <div className="profile-photo-controls">
                                            <button
                                                type="button"
                                                onClick={() => movePhoto(index, -1)}
                                                disabled={index === 0 || saving}
                                                aria-label="Move photo left"
                                            >
                                                ←
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => movePhoto(index, 1)}
                                                disabled={
                                                    index === photos.length - 1 || saving
                                                }
                                                aria-label="Move photo right"
                                            >
                                                →
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => removePhoto(index)}
                                                disabled={
                                                    photos.length <= MIN_PHOTOS || saving
                                                }
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <label
                                htmlFor="profilePhotos"
                                className={`profile-photo-add ${photos.length >= MAX_PHOTOS ? 'disabled' : ''
                                    }`}
                            >
                                {photos.length >= MAX_PHOTOS
                                    ? 'Maximum of 6 photos reached'
                                    : '+ Add photos'}
                            </label>

                            <input
                                id="profilePhotos"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                onChange={handlePhotoFiles}
                                disabled={photos.length >= MAX_PHOTOS || saving}
                                style={{ display: 'none' }}
                            />

                            <p className="profile-photo-help">
                                {photos.length} of {MAX_PHOTOS} photos added.
                                You need at least {MIN_PHOTOS} photos to complete
                                your profile. JPEG, PNG or WebP only. Maximum
                                5 MB per photo.
                            </p>

                            <div
                                className="profile-card-description"
                                style={{ marginTop: 25, marginBottom: 0 }}
                            >
                                <strong>One last look</strong>

                                <p style={{ marginTop: 12 }}>
                                    Name: {formData.display_name}
                                </p>

                                <p>Gender: {formData.gender}</p>
                                <p>
                                    Intentions: {formData.connection_intentions.join(', ')}
                                </p>
                                <p>Interested in: {formData.interested_in}</p>
                                <p>Location: {formData.city}, {formData.country}</p>
                            </div>
                        </>
                    )}

                    {errorMessage && (
                        <p className="profile-error">{errorMessage}</p>
                    )}

                    <div className="profile-buttons">
                        {step > 1 && (
                            <button
                                type="button"
                                className="profile-back"
                                onClick={previousStep}
                                disabled={saving}
                            >
                                Back
                            </button>
                        )}

                        {step < 5 ? (
                            <button
                                type="button"
                                className="profile-next"
                                onClick={nextStep}
                                disabled={saving}
                            >
                                Continue
                            </button>
                        ) : (
                            <button
                                type="submit"
                                className="profile-next"
                                disabled={saving || photos.length < MIN_PHOTOS}
                            >
                                {saving ? 'Saving profile...' : 'Complete profile'}
                            </button>
                        )}
                    </div>
                </form>

                <p className="profile-footer">
                    Where connections begin.
                </p>
            </section>
        </main>
    )
}

export default ProfileSetup
