
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabaseClient'

function ForgotPassword() {
    const [email, setEmail] = useState('')
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)

    const handleSubmit = async () => {
        setError('')
        setSuccess(false)

        const cleanEmail = email.trim()

        if (!cleanEmail) {
            setError('Please enter your email address.')
            return
        }

        setLoading(true)

        try {
            console.log('Starting password reset...')
            console.log('Email:', cleanEmail)
            console.log('Redirect URL:', `${window.location.origin}/reset-password`)

            const result = await supabase.auth.resetPasswordForEmail(
                cleanEmail,
                {
                    redirectTo: `${window.location.origin}/reset-password`
                }
            )

            console.log('Supabase response:', result)

            if (result.error) {
                throw result.error
            }

            setSuccess(true)

        } catch (err) {
            console.error('Password reset failed:', err)

            setError(
                err.message ||
                'Something went wrong. Please try again.'
            )
        } finally {
            setLoading(false)
        }
    }

    return (
        <main className="register-page">
            <div className="register-container">

                <Link to="/" className="register-logo">
                    KAYTOW
                </Link>

                <p className="register-label">ACCOUNT RECOVERY</p>

                <h1>Forgot your password?</h1>

                <p className="register-description">
                    It happens. Enter the email address
                    associated with your account and we'll
                    help you get back in.
                </p>

                {success ? (
                    <div className="form-message success">
                        If an account exists with that email,
                        a password-reset link will be sent.
                        Please check your inbox and spam folder.
                    </div>
                ) : (
                    <div className="register-form">
                        <div className="form-group">
                            <label htmlFor="reset-email">
                                Email address
                            </label>

                            <input
                                type="email"
                                id="reset-email"
                                placeholder="Enter your email address"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                disabled={loading}
                            />
                        </div>

                        {error && (
                            <p className="form-error">{error}</p>
                        )}

                        <button
                            type="button"
                            className="register-button"
                            onClick={handleSubmit}
                            disabled={loading}
                        >
                            {loading ? 'Sending...' : 'Reset Password'}
                        </button>
                    </div>
                )}

                {success && (
                    <button
                        type="button"
                        className="register-button"
                        onClick={() => {
                            setSuccess(false)
                            setEmail('')
                        }}
                    >
                        Try another email
                    </button>
                )}

                <p className="register-login">
                    Remember your password?
                    <Link to="/login"> Log in</Link>
                </p>

                <Link to="/" className="register-back">
                    ← Back to homepage
                </Link>

            </div>
        </main>
    )
}

export default ForgotPassword
