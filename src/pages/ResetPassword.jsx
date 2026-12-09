
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function ResetPassword() {
    const navigate = useNavigate()

    const [checking, setChecking] = useState(true)
    const [hasSession, setHasSession] = useState(false)
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)

    useEffect(() => {
        let active = true

        const checkSession = async () => {
            const { data, error } = await supabase.auth.getSession()

            if (!active) return

            if (error) {
                setError('We could not verify your reset link. Please request another one.')
            }

            setHasSession(Boolean(data?.session))
            setChecking(false)
        }

        checkSession()

        const {
            data: { subscription }
        } = supabase.auth.onAuthStateChange((event, session) => {
            if (!active) return

            if (event === 'PASSWORD_RECOVERY' || session) {
                setHasSession(Boolean(session))
            }
        })

        return () => {
            active = false
            subscription.unsubscribe()
        }
    }, [])

    const handleSubmit = async (event) => {
        event.preventDefault()
        setError('')

        if (password.length < 8) {
            setError('Your password must be at least 8 characters long.')
            return
        }

        if (password !== confirmPassword) {
            setError('Your passwords do not match.')
            return
        }

        setLoading(true)

        try {
            const { error } = await supabase.auth.updateUser({
                password
            })

            if (error) {
                throw error
            }

            setSuccess(true)

            await supabase.auth.signOut()
        } catch (err) {
            console.error('Password update error:', err)
            setError(
                err.message || 'We could not update your password. Please try again.'
            )
        } finally {
            setLoading(false)
        }
    }

    if (checking) {
        return (
            <main className="register-page">
                <div className="register-container">
                    <Link to="/" className="register-logo">
                        KAYTOW
                    </Link>

                    <p className="register-description">
                        Verifying your password-reset link...
                    </p>
                </div>
            </main>
        )
    }

    if (!hasSession && !success) {
        return (
            <main className="register-page">
                <div className="register-container">
                    <Link to="/" className="register-logo">
                        KAYTOW
                    </Link>

                    <p className="register-label">
                        ACCOUNT RECOVERY
                    </p>

                    <h1>Reset link unavailable</h1>

                    <p className="register-description">
                        This link may have expired or already been used.
                        Please request a new password-reset email.
                    </p>

                    <Link to="/forgot-password" className="register-button">
                        Request another link
                    </Link>

                    <p className="register-login">
                        <Link to="/login">Back to login</Link>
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
                    ACCOUNT RECOVERY
                </p>

                <h1>
                    {success ? 'Password updated!' : 'Create a new password'}
                </h1>

                <p className="register-description">
                    {success
                        ? 'Your password has been changed successfully. You can now log in with your new password.'
                        : 'Choose a new password for your KAYTOW account.'}
                </p>

                {success ? (
                    <Link to="/login" className="register-button">
                        Go to login
                    </Link>
                ) : (
                    <form
                        className="register-form"
                        onSubmit={handleSubmit}
                    >
                        <div className="form-group">
                            <label htmlFor="password">
                                New password
                            </label>

                            <input
                                type="password"
                                id="password"
                                placeholder="Enter your new password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                minLength={8}
                                autoComplete="new-password"
                                required
                            />
                        </div>

                        <div className="form-group">
                            <label htmlFor="confirmPassword">
                                Confirm new password
                            </label>

                            <input
                                type="password"
                                id="confirmPassword"
                                placeholder="Confirm your new password"
                                value={confirmPassword}
                                onChange={(event) => setConfirmPassword(event.target.value)}
                                minLength={8}
                                autoComplete="new-password"
                                required
                            />
                        </div>

                        {error && (
                            <p className="form-error">
                                {error}
                            </p>
                        )}

                        <button
                            type="submit"
                            className="register-button"
                            disabled={loading}
                        >
                            {loading ? 'Updating...' : 'Update Password'}
                        </button>
                    </form>
                )}

                <p className="register-login">
                    <Link to="/login">Back to login</Link>
                </p>

                <Link to="/" className="register-back">
                    ← Back to homepage
                </Link>

            </div>
        </main>
    )
}

export default ResetPassword
