
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function Register() {
    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)

    const [email, setEmail] = useState('')
    const [emailTouched, setEmailTouched] = useState(false)
    const [emailAlreadyRegistered, setEmailAlreadyRegistered] = useState(false)

    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')

    const [day, setDay] = useState('')
    const [month, setMonth] = useState('')
    const [year, setYear] = useState('')

    const [ageError, setAgeError] = useState('')
    const [passwordError, setPasswordError] = useState('')

    const [errorMessage, setErrorMessage] = useState('')
    const [loading, setLoading] = useState(false)

    const [verificationEmail, setVerificationEmail] = useState('')
    const [resendLoading, setResendLoading] = useState(false)
    const [resendMessage, setResendMessage] = useState('')
    const [resendError, setResendError] = useState('')

    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

    const passwordRequirements = [
        password.length >= 8,
        /[A-Z]/.test(password) && /[a-z]/.test(password),
        /\d/.test(password),
        /[^A-Za-z0-9]/.test(password),
    ]

    const strengthScore = passwordRequirements.filter(Boolean).length

    const strengthLabels = [
        'Weak',
        'Fair',
        'Strong',
        'Very strong',
    ]

    const currentYear = new Date().getFullYear()

    function calculateAge(date) {
        const today = new Date()
        const birthDate = new Date(`${date}T00:00:00`)

        let age = today.getFullYear() - birthDate.getFullYear()

        const monthDifference = today.getMonth() - birthDate.getMonth()

        if (
            monthDifference < 0 ||
            (monthDifference === 0 && today.getDate() < birthDate.getDate())
        ) {
            age--
        }

        return age
    }

    function getDateOfBirth() {
        if (!day || !month || !year) return ''

        return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
    }

    async function handleSubmit(event) {
        event.preventDefault()

        setErrorMessage('')
        setEmailAlreadyRegistered(false)
        setPasswordError('')
        setAgeError('')
        setEmailTouched(true)

        if (!emailValid) {
            setErrorMessage('Please enter a valid email address.')
            return
        }

        if (!day || !month || !year) {
            setAgeError('Please enter your complete date of birth.')
            return
        }

        const dateOfBirth = getDateOfBirth()
        const birthDate = new Date(`${dateOfBirth}T00:00:00`)

        if (
            birthDate.getFullYear() !== Number(year) ||
            birthDate.getMonth() + 1 !== Number(month) ||
            birthDate.getDate() !== Number(day)
        ) {
            setAgeError('Please enter a valid date of birth.')
            return
        }

        if (birthDate > new Date()) {
            setAgeError('Your date of birth cannot be in the future.')
            return
        }

        if (calculateAge(dateOfBirth) < 18) {
            setAgeError('You must be at least 18 years old to join KAYTOW.')
            return
        }

        if (strengthScore !== 4) {
            setPasswordError('Please meet all password requirements.')
            return
        }

        if (password !== confirmPassword) {
            setPasswordError('Your passwords do not match.')
            return
        }

        setLoading(true)

        try {
            const { data, error } = await supabase.auth.signUp({
                email: email.trim(),
                password,
                options: {
                    emailRedirectTo: `${window.location.origin}/login`,
                    data: {
                        date_of_birth: dateOfBirth,
                    },
                },
            })

            if (error) {
                setErrorMessage(error.message)
                return
            }

            // Supabase may return an empty identities array
            // when the email is already associated with an account.
            if (
                data.user &&
                Array.isArray(data.user.identities) &&
                data.user.identities.length === 0
            ) {
                setEmailAlreadyRegistered(true)
                setPassword('')
                setConfirmPassword('')
                return
            }

            setVerificationEmail(email.trim())
            setPassword('')
            setConfirmPassword('')

        } catch {
            setErrorMessage(
                'Something went wrong. Please check your internet connection and try again.'
            )
        } finally {
            setLoading(false)
        }
    }

    async function handleResendEmail() {
        setResendLoading(true)
        setResendMessage('')
        setResendError('')

        try {
            const { error } = await supabase.auth.resend({
                type: 'signup',
                email: verificationEmail,
            })

            if (error) {
                setResendError(error.message)
                return
            }

            setResendMessage(
                'A new verification email has been sent. Please check your inbox.'
            )

        } catch {
            setResendError(
                'Unable to resend the email. Please try again.'
            )
        } finally {
            setResendLoading(false)
        }
    }

    // Email verification screen
    if (verificationEmail) {
        return (
            <main className="register-page">
                <div className="register-container">

                    <Link to="/" className="register-logo">
                        KAYTOW
                    </Link>

                    <div style={{
                        textAlign: 'center',
                        padding: '35px 0 20px',
                    }}>
                        <div style={{
                            fontSize: '55px',
                            marginBottom: '20px',
                            color: '#793D4D',
                        }}>
                            ✉
                        </div>

                        <p className="register-label">
                            ONE LAST STEP
                        </p>

                        <h1>
                            Check your inbox.
                        </h1>

                        <p className="register-description">
                            We've sent a verification link to:
                        </p>

                        <p style={{
                            fontWeight: '600',
                            wordBreak: 'break-word',
                            marginBottom: '25px',
                        }}>
                            {verificationEmail}
                        </p>

                        <p className="register-description">
                            Open the email and click the verification link
                            to activate your KAYTOW account.
                        </p>
                    </div>

                    {resendMessage && (
                        <p className="success-message">
                            {resendMessage}
                        </p>
                    )}

                    {resendError && (
                        <p className="field-error">
                            {resendError}
                        </p>
                    )}

                    <button
                        type="button"
                        className="register-button"
                        onClick={handleResendEmail}
                        disabled={resendLoading}
                    >
                        {resendLoading
                            ? 'Sending...'
                            : 'Resend verification email'}
                    </button>

                    <p
                        className="register-description"
                        style={{
                            textAlign: 'center',
                            marginTop: '20px',
                        }}
                    >
                        Didn't receive it? Check your spam or junk folder.
                    </p>

                    <p className="register-login">
                        Already verified?
                        <Link to="/login"> Log in</Link>
                    </p>

                    <Link to="/" className="register-back">
                        ← Back to homepage
                    </Link>

                </div>
            </main>
        )
    }

    // Registration form
    return (
        <main className="register-page">
            <div className="register-container">

                <Link to="/" className="register-logo">
                    KAYTOW
                </Link>

                <p className="register-label">
                    YOUR STORY STARTS HERE
                </p>

                <h1>
                    Create your account.
                </h1>

                <p className="register-description">
                    Join KAYTOW and discover connections
                    that could become something meaningful.
                </p>

                <form className="register-form" onSubmit={handleSubmit}>

                    <div className="form-group">
                        <label htmlFor="email">
                            Email address
                        </label>

                        <input
                            type="email"
                            id="email"
                            placeholder="Enter your email address"
                            value={email}
                            onChange={(event) => {
                                setEmail(event.target.value)
                                setEmailAlreadyRegistered(false)
                                setErrorMessage('')
                            }}
                            onBlur={() => setEmailTouched(true)}
                            required
                        />

                        {emailTouched && email && !emailValid && (
                            <p className="field-error">
                                Please enter a valid email address.
                            </p>
                        )}
                    </div>

                    <div className="form-group">
                        <label>
                            Date of birth
                        </label>

                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 1.3fr 1.4fr',
                            gap: '10px',
                        }}>

                            <input
                                type="number"
                                placeholder="DD"
                                aria-label="Day"
                                min="1"
                                max="31"
                                value={day}
                                onChange={(event) => setDay(event.target.value)}
                                required
                            />

                            <div style={{
                                position: 'relative',
                                width: '100%',
                            }}>
                                <select
                                    aria-label="Month"
                                    value={month}
                                    onChange={(event) => setMonth(event.target.value)}
                                    required
                                    style={{
                                        width: '100%',
                                        height: '45px',
                                        padding: '0 32px 0 12px',
                                        border: '1px solid #ded3c8',
                                        borderRadius: '4px',
                                        backgroundColor: '#fffdfa',
                                        color: month ? '#252323' : '#99918a',
                                        fontSize: '13px',
                                        fontFamily: 'inherit',
                                        appearance: 'none',
                                        WebkitAppearance: 'none',
                                        cursor: 'pointer',
                                        outline: 'none',
                                    }}
                                >
                                    <option value="">Month</option>

                                    {[
                                        'January', 'February', 'March',
                                        'April', 'May', 'June',
                                        'July', 'August', 'September',
                                        'October', 'November', 'December',
                                    ].map((name, index) => (
                                        <option
                                            key={name}
                                            value={String(index + 1)}
                                        >
                                            {name}
                                        </option>
                                    ))}
                                </select>

                                <span style={{
                                    position: 'absolute',
                                    right: '13px',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    pointerEvents: 'none',
                                    color: '#793D4D',
                                    fontSize: '12px',
                                }}>
                                    ▼
                                </span>
                            </div>

                            <input
                                type="number"
                                placeholder="YYYY"
                                aria-label="Year"
                                min="1900"
                                max={currentYear}
                                value={year}
                                onChange={(event) => setYear(event.target.value)}
                                required
                            />

                        </div>

                        {ageError && (
                            <p className="field-error">
                                {ageError}
                            </p>
                        )}
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">
                            Password
                        </label>

                        <div className="password-wrapper">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                id="password"
                                placeholder="Create a password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                required
                            />

                            <button
                                type="button"
                                className="password-toggle"
                                onClick={() => setShowPassword(!showPassword)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                            >
                                {showPassword ? 'Hide' : 'Show'}
                            </button>
                        </div>

                        {password && (
                            <div className="password-strength">

                                <div className="strength-heading">
                                    <span>Password strength</span>

                                    <strong>
                                        {strengthLabels[strengthScore - 1] || 'Weak'}
                                    </strong>
                                </div>

                                <div className="strength-bars">
                                    {[1, 2, 3, 4].map((level) => (
                                        <div
                                            key={level}
                                            className={`strength-bar ${strengthScore >= level
                                                ? `strength-level-${strengthScore}`
                                                : ''
                                                }`}
                                        />
                                    ))}
                                </div>

                                <div className="password-requirements">
                                    <p className={passwordRequirements[0] ? 'requirement-passed' : ''}>
                                        ✓ At least 8 characters
                                    </p>

                                    <p className={passwordRequirements[1] ? 'requirement-passed' : ''}>
                                        ✓ Uppercase and lowercase letters
                                    </p>

                                    <p className={passwordRequirements[2] ? 'requirement-passed' : ''}>
                                        ✓ At least one number
                                    </p>

                                    <p className={passwordRequirements[3] ? 'requirement-passed' : ''}>
                                        ✓ At least one special character
                                    </p>
                                </div>

                            </div>
                        )}
                    </div>

                    <div className="form-group">
                        <label htmlFor="confirmPassword">
                            Confirm password
                        </label>

                        <div className="password-wrapper">
                            <input
                                type={showConfirmPassword ? 'text' : 'password'}
                                id="confirmPassword"
                                placeholder="Enter your password again"
                                value={confirmPassword}
                                onChange={(event) => setConfirmPassword(event.target.value)}
                                required
                            />

                            <button
                                type="button"
                                className="password-toggle"
                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                            >
                                {showConfirmPassword ? 'Hide' : 'Show'}
                            </button>
                        </div>

                        {confirmPassword && password !== confirmPassword && (
                            <p className="field-error">
                                Your passwords do not match.
                            </p>
                        )}
                    </div>

                    {passwordError && (
                        <p className="field-error">
                            {passwordError}
                        </p>
                    )}

                    {errorMessage && (
                        <p className="field-error">
                            {errorMessage}
                        </p>
                    )}

                    {emailAlreadyRegistered && (
                        <div
                            className="field-error"
                            style={{
                                lineHeight: '1.8',
                                marginBottom: '15px',
                            }}
                        >
                            <p>
                                We couldn't complete your registration.
                                If you already have an account with this email,
                                please log in or reset your password.
                            </p>

                            <p style={{ marginTop: '8px' }}>
                                <Link to="/login">
                                    Log in
                                </Link>
                                {' or '}
                                <Link to="/forgot-password">
                                    Forgot password?
                                </Link>
                            </p>
                        </div>
                    )}

                    <label className="register-checkbox">
                        <input type="checkbox" required />

                        <span>
                            I agree to KAYTOW's Terms of Service and Privacy Policy.
                        </span>
                    </label>

                    <label className="register-checkbox">
                        <input type="checkbox" required />

                        <span>
                            I confirm that I am 18 years old or above.
                        </span>
                    </label>

                    <button
                        type="submit"
                        className="register-button"
                        disabled={loading}
                    >
                        {loading ? 'Creating account...' : 'Create Account'}
                    </button>

                </form>

                <p className="register-login">
                    Already have an account?
                    <Link to="/login"> Log in</Link>
                </p>

                <Link to="/" className="register-back">
                    ← Back to homepage
                </Link>

            </div>
        </main>
    )
}

export default Register
