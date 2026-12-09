
import {
  Routes,
  Route,
  Link,
  useLocation,
  Navigate
} from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import Navbar from './components/Navbar'
import Register from './pages/Register'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import Discovery from './pages/Discovery'
import ViewProfile from './pages/ViewProfile'
import Matches from './pages/Matches'
import Chat from './pages/Chat'
import Messages from './pages/Messages'
import Notifications from './pages/Notifications'
import ProfileSetup from './pages/ProfileSetup'
import Settings from './pages/Settings'
import EditProfile from './pages/EditProfile'
import About from './pages/About'
import heroImg from './assets/hero.jpg'
import './App.css'

// Apply the saved theme before React renders anything.
// This prevents the page from briefly appearing in Light Mode on refresh.
function applySavedTheme() {
  try {
    const preference = localStorage.getItem('velora-theme') || 'light'

    const systemDark = window.matchMedia(
      '(prefers-color-scheme: dark)'
    ).matches

    const actualTheme =
      preference === 'system'
        ? (systemDark ? 'dark' : 'light')
        : preference

    document.documentElement.setAttribute(
      'data-theme',
      actualTheme
    )
  } catch {
    document.documentElement.setAttribute('data-theme', 'light')
  }
}

// Run immediately when this module loads.
applySavedTheme()

function Home() {
  return (
    <>
      <main className="hero-section">
        <img
          src={heroImg}
          alt="A couple sharing a special moment"
          className="hero-background"
        />

        <div className="hero-overlay"></div>

        <div className="hero-content">
          <p className="hero-label">CONNECTIONS WITHOUT BORDERS</p>

          <h1>
            Your next connection
            could be anywhere.
          </h1>

          <p className="hero-description">
            Meet new people, discover meaningful
            connections, and find someone who
            shares your world.
          </p>

          <Link to="/register" className="hero-button">
            Find Your Connection
          </Link>
        </div>

        <div className="hero-scroll">
          SCROLL TO EXPLORE
        </div>
      </main>

      <section className="intentions-section" id="discover">
        <div className="section-heading">
          <p className="section-label">YOUR CONNECTION, YOUR WAY</p>
          <h2>Connections for every intention.</h2>
          <p>
            However you hope to connect, there's
            a place for you at KAYTOW.
          </p>
        </div>

        <div className="intentions-grid">
          <article className="intention-card love-card">
            <div className="card-number">01</div>
            <div className="card-content">
              <h3>Love</h3>
              <p>
                Find meaningful connections
                that could become something
                beautiful.
              </p>
              <a href="#signup">Explore love ↗</a>
            </div>
          </article>

          <article className="intention-card dating-card">
            <div className="card-number">02</div>
            <div className="card-content">
              <h3>Dating</h3>
              <p>
                Meet interesting people and
                discover where a new connection
                could lead.
              </p>
              <a href="#signup">Explore dating ↗</a>
            </div>
          </article>

          <article className="intention-card friendship-card">
            <div className="card-number">03</div>
            <div className="card-content">
              <h3>Friendship</h3>
              <p>
                Meet people who share your
                interests, passions and world.
              </p>
              <a href="#signup">Explore friendship ↗</a>
            </div>
          </article>
        </div>
      </section>

      <section className="how-section" id="how-it-works">
        <div className="section-heading">
          <p className="section-label">A SIMPLE BEGINNING</p>
          <h2>Finding your connection is simple.</h2>
          <p>
            A few simple steps can open the door
            to a whole new connection.
          </p>
        </div>

        <div className="steps-grid">
          <article className="step-card">
            <span className="step-number">01</span>
            <div className="step-icon">✧</div>
            <h3>Create your profile</h3>
            <p>
              Tell your story, share your interests
              and show the world who you are.
            </p>
          </article>

          <article className="step-card">
            <span className="step-number">02</span>
            <div className="step-icon">⌕</div>
            <h3>Discover people</h3>
            <p>
              Explore people nearby or across
              the world who match your interests.
            </p>
          </article>

          <article className="step-card">
            <span className="step-number">03</span>
            <div className="step-icon">♡</div>
            <h3>Make a connection</h3>
            <p>
              Find someone you connect with
              and see where your story goes.
            </p>
          </article>
        </div>
      </section>

      <section className="why-section" id="about">
        <div className="section-heading">
          <p className="section-label">THE KAYTOW DIFFERENCE</p>
          <h2>More than just meeting people.</h2>
          <p>
            A space designed to bring people
            together, wherever they are and
            whatever connection they seek.
          </p>
        </div>

        <div className="why-grid">
          <article className="why-card">
            <span className="why-number">01</span>
            <div className="why-icon">◎</div>
            <h3>Connections without borders</h3>
            <p>
              Meet people in your neighbourhood
              or discover new connections
              from anywhere in the world.
            </p>
          </article>

          <article className="why-card">
            <span className="why-number">02</span>
            <div className="why-icon">✧</div>
            <h3>Your intentions, your choice</h3>
            <p>
              Whether you're looking for love,
              dating or friendship, connect
              in a way that feels right for you.
            </p>
          </article>

          <article className="why-card">
            <span className="why-number">03</span>
            <div className="why-icon">♡</div>
            <h3>Safety matters</h3>
            <p>
              With tools to block and report
              unwanted behaviour, your
              experience matters to us.
            </p>
          </article>

          <article className="why-card">
            <span className="why-number">04</span>
            <div className="why-icon">∞</div>
            <h3>Meaningful connections</h3>
            <p>
              Go beyond profiles and discover
              people who could become an
              important part of your story.
            </p>
          </article>
        </div>
      </section>

      <section className="cta-section" id="signup">
        <p className="cta-label">YOUR STORY STARTS HERE</p>

        <h2>
          Somewhere out there,
          a connection is waiting.
        </h2>

        <p>
          Take the first step. Discover new people
          and see where a connection can lead.
        </p>

        <Link to="/register" className="cta-button">
          Join KAYTOW
        </Link>

        <span className="cta-note">
          Where connections begin.
        </span>
      </section>

      <footer className="footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Link to="/" className="footer-logo">KAYTOW</Link>
            <p>Where connections begin.</p>
            <span>Meet people. Discover possibilities.</span>
          </div>

          <div className="footer-links">
            <div className="footer-column">
              <h4>Explore</h4>
              <a href="#discover">Discover</a>
              <a href="#how-it-works">How it works</a>
              <a href="#about">About KAYTOW</a>
            </div>

            <div className="footer-column">
              <h4>Support</h4>
              <a href="#safety">Safety</a>
              <a href="#help">Help centre</a>
              <a href="#contact">Contact us</a>
            </div>

            <div className="footer-column">
              <h4>Legal</h4>
              <a href="#privacy">Privacy policy</a>
              <a href="#terms">Terms of service</a>
              <a href="#cookies">Cookie policy</a>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p>
            © {new Date().getFullYear()} KAYTOW. All rights reserved.
          </p>
          <p>Made for connections everywhere.</p>
        </div>
      </footer>
    </>
  )
}

function AppLayout() {
  const location = useLocation()

  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)

  const [themePreference, setThemePreference] = useState(() => {
    try {
      return localStorage.getItem('velora-theme') || 'light'
    } catch {
      return 'light'
    }
  })

  // Track the user's Supabase authentication session.
  useEffect(() => {
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    function applyTheme(preference) {
      const systemDark = window.matchMedia(
        '(prefers-color-scheme: dark)'
      ).matches

      const actualTheme =
        preference === 'system'
          ? (systemDark ? 'dark' : 'light')
          : preference

      document.documentElement.setAttribute(
        'data-theme',
        actualTheme
      )
    }

    applyTheme(themePreference)

    const handleThemeChange = (event) => {
      const preference = event.detail

      if (['light', 'dark', 'system'].includes(preference)) {
        setThemePreference(preference)
      }
    }

    const handleStorageChange = (event) => {
      if (event.key === 'velora-theme') {
        setThemePreference(event.newValue || 'light')
      }
    }

    const mediaQuery = window.matchMedia(
      '(prefers-color-scheme: dark)'
    )

    const handleSystemChange = () => {
      if (themePreference === 'system') {
        applyTheme('system')
      }
    }

    window.addEventListener(
      'velora-theme-change',
      handleThemeChange
    )

    window.addEventListener('storage', handleStorageChange)
    mediaQuery.addEventListener('change', handleSystemChange)

    return () => {
      window.removeEventListener(
        'velora-theme-change',
        handleThemeChange
      )
      window.removeEventListener('storage', handleStorageChange)
      mediaQuery.removeEventListener('change', handleSystemChange)
    }
  }, [themePreference])

  const hideNavbar =
    location.pathname === '/login' ||
    location.pathname === '/register' ||
    location.pathname === '/forgot-password' ||
    location.pathname === '/reset-password'

  return (
    <>
      {!hideNavbar && <Navbar />}

      <Routes>
        <Route
          path="/"
          element={
            authLoading
              ? null
              : user
                ? <Navigate to="/dashboard" replace />
                : <Home />
          }
        />

        <Route path="/about" element={<About />} />
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/profile-setup" element={<ProfileSetup />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/discovery" element={<Discovery />} />
        <Route path="/matches" element={<Matches />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/chat/:matchId" element={<Chat />} />
        <Route path="/profile/:profileId" element={<ViewProfile />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/edit-profile" element={<EditProfile />} />
      </Routes>
    </>
  )
}

function App() {
  return <AppLayout />
}

export default App
