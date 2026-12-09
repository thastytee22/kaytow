
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, prepareAuthStorage } from '../supabaseClient'

function Login() {
    const [showPassword, setShowPassword] = useState(false)
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [rememberMe, setRememberMe] = useState(
        () => localStorage.getItem('velora-remember-session') !== 'false'
    )
    const [errorMessage, setErrorMessage] = useState('')
    const [loading, setLoading] = useState(false)
    const [checkingSession, setCheckingSession] = useState(true)

    const navigate = useNavigate()

    async function redirectUser(user) {
        const [
            { data: profile, error: profileError },
            { data: privateDetails, error: privateError },
            { count: photoCount, error: photoError },
        ] = await Promise.all([
            supabase
                .from('profiles')
                .select(
                    'display_name, gender, interested_in, connection_intentions, country, city'
                )
                .eq('id', user.id)
                .maybeSingle(),

            supabase
                .from('profile_private_details')
                .select('date_of_birth')
                .eq('profile_id', user.id)
                .maybeSingle(),

            supabase
                .from('profile_photos')
                .select('id', { count: 'exact', head: true })
                .eq('profile_id', user.id),
        ])

        if (profileError || privateError || photoError) {
            console.error('Profile check failed:', {
                profileError,
                privateError,
                photoError,
            })

            setErrorMessage(
                'We could not check your profile. Please try again.'
            )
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
            profile.city?.trim() &&
            privateDetails?.date_of_birth &&
            photoCount >= 2

        navigate(profileComplete ? '/dashboard' : '/profile-setup', {
            replace: true,
        })
    }

    useEffect(() => {
        let active = true

        async function checkExistingSession() {
            try {
                const { data: { session }, error } =
                    await supabase.auth.getSession()

                if (!active) return

                if (error) {
                    setErrorMessage('Unable to check your login session.')
                    return
                }

                if (session?.user) {
                    await redirectUser(session.user)
                }
            } catch {
                if (active) {
                    setErrorMessage('Unable to check your login session.')
                }
            } finally {
                if (active) {
                    setCheckingSession(false)
                }
            }
        }

        checkExistingSession()

        return () => {
            active = false
        }
    }, [])

    async function handleLogin(event) {
        event.preventDefault()

        setErrorMessage('')
        setLoading(true)

        try {
            await prepareAuthStorage(rememberMe)

            const { data, error } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            })

            if (error) {
                setErrorMessage(error.message)
                return
            }

            if (!data.user) {
                setErrorMessage(
                    'Unable to verify your account. Please try again.'
                )
                return
            }

            await redirectUser(data.user)

        } catch {
            setErrorMessage(
                'Something went wrong. Please check your internet connection and try again.'
            )
        } finally {
            setLoading(false)
        }
    }

    if (checkingSession) {
        return (
            <main className="register-page">
                <div className="register-container">
                    <Link to="/" className="register-logo">
                        KAYTOW
                    </Link>

                    <p className="register-description">
                        Preparing your experience...
                    </p>
                </div>
            </main>
        )
    }

    return (
        <main className="register-page">
            <div className="register-container">

                <Link to="/" className="register-logo">
                    KAYTOW
                </Link>

                <p className="register-label">
                    WELCOME BACK
                </p>

                <h1>
                    Good to see you again.
                </h1>

                <p className="register-description">
                    Log in to continue discovering
                    meaningful connections.
                </p>

                <form className="register-form" onSubmit={handleLogin}>

                    <div className="form-group">
                        <label htmlFor="email">
                            Email address
                        </label>

                        <input
                            type="email"
                            id="email"
                            placeholder="Enter your email address"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            required
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">
                            Password
                        </label>

                        <div className="password-wrapper">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                id="password"
                                placeholder="Enter your password"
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
                    </div>

                    <div className="login-options">
                        <label className="register-checkbox">
                            <input
                                type="checkbox"
                                checked={rememberMe}
                                onChange={(event) => setRememberMe(event.target.checked)}
                            />
                            <span>Remember me</span>
                        </label>

                        <Link to="/forgot-password">
                            Forgot password?
                        </Link>
                    </div>

                    {errorMessage && (
                        <p className="field-error">
                            {errorMessage}
                        </p>
                    )}

                    <button
                        type="submit"
                        className="register-button"
                        disabled={loading}
                    >
                        {loading ? 'Logging in...' : 'Log In'}
                    </button>

                </form>

                <p className="register-login">
                    Don't have an account?
                    <Link to="/register"> Create one</Link>
                </p>

                <Link to="/" className="register-back">
                    ← Back to homepage
                </Link>

            </div>
        </main>
    )
}

export default Login
