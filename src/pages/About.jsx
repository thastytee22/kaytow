
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import './About.css'

function About() {
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        let active = true

        async function checkUser() {
            const {
                data: { user: currentUser },
                error
            } = await supabase.auth.getUser()

            if (!active) return

            if (!error) {
                setUser(currentUser)
            }

            setLoading(false)
        }

        checkUser()

        const {
            data: { subscription }
        } = supabase.auth.onAuthStateChange((_event, session) => {
            if (!active) return

            setUser(session?.user ?? null)
            setLoading(false)
        })

        return () => {
            active = false
            subscription.unsubscribe()
        }
    }, [])

    if (loading) {
        return <main className="about-loading" />
    }

    // Logged-in members get the KAYTOW community experience.
    if (user) {
        return (
            <main className="about-page">

                <section className="about-member-hero">
                    <p className="about-label">THE KAYTOW COMMUNITY</p>

                    <h1>
                        People. Stories.
                        <span> Possibilities.</span>
                    </h1>

                    <p>
                        Every person has a story. Every connection
                        holds a possibility. KAYTOW exists to bring
                        people closer together.
                    </p>

                    <Link to="/discovery" className="about-button">
                        Continue Discovering
                    </Link>
                </section>

                <section className="about-welcome">
                    <p className="about-label">YOUR PLACE IN KAYTOW</p>

                    <h2>
                        You're part of something that begins
                        with a connection.
                    </h2>

                    <p>
                        Whether you're here to find love, explore
                        dating or build genuine friendships, your
                        journey is yours to shape. Be open to
                        possibilities, take your time and let
                        connections develop naturally.
                    </p>
                </section>

                <section className="about-member-features">
                    <div className="about-section-heading">
                        <p className="about-label">MAKE THE MOST OF KAYTOW</p>
                        <h2>Your connections, all in one place.</h2>
                    </div>

                    <div className="about-values-grid">

                        <article>
                            <span>01</span>
                            <h3>Discover</h3>
                            <p>
                                Explore profiles and meet people
                                nearby or from different parts
                                of the world.
                            </p>
                            <Link to="/discovery">Explore people →</Link>
                        </article>

                        <article>
                            <span>02</span>
                            <h3>Matches</h3>
                            <p>
                                Find the people who have
                                mutually expressed interest
                                in connecting with you.
                            </p>
                            <Link to="/matches">View your matches →</Link>
                        </article>

                        <article>
                            <span>03</span>
                            <h3>Messages</h3>
                            <p>
                                Start conversations and get
                                to know the people you've
                                connected with.
                            </p>
                            <Link to="/messages">Open messages →</Link>
                        </article>

                        <article>
                            <span>04</span>
                            <h3>Your profile</h3>
                            <p>
                                Keep your profile up to date
                                and let people get to know
                                the real you.
                            </p>
                            <Link to="/settings">Manage your account →</Link>
                        </article>

                    </div>
                </section>

                <section className="about-member-values">
                    <div className="about-section-heading">
                        <p className="about-label">WHAT WE BELIEVE IN</p>
                        <h2>The kind of community we want to build.</h2>
                    </div>

                    <div className="about-beliefs-grid">
                        <article>
                            <h3>Authenticity</h3>
                            <p>
                                Be yourself. Genuine connections
                                begin when people can show
                                who they really are.
                            </p>
                        </article>

                        <article>
                            <h3>Respect</h3>
                            <p>
                                Every person deserves to be
                                treated with kindness and
                                consideration.
                            </p>
                        </article>

                        <article>
                            <h3>Safety</h3>
                            <p>
                                Your comfort matters. We want
                                KAYTOW to be a place where
                                people feel respected.
                            </p>
                        </article>

                        <article>
                            <h3>Possibility</h3>
                            <p>
                                A new connection can begin
                                in unexpected ways. Stay
                                open to meeting people.
                            </p>
                        </article>
                    </div>
                </section>

                <section className="about-member-cta">
                    <p className="about-label">YOUR NEXT CHAPTER</p>
                    <h2>There's always someone new to meet.</h2>
                    <p>
                        Keep exploring. Your next meaningful
                        connection could be just around the corner.
                    </p>
                    <Link to="/discovery" className="about-button">
                        Explore KAYTOW
                    </Link>
                </section>

            </main>
        )
    }

    // Visitors who are not logged in get the introduction to KAYTOW.
    return (
        <main className="about-page">

            <section className="about-hero">
                <p className="about-label">GET TO KNOW US</p>

                <h1>
                    Where connections
                    <span> begin.</span>
                </h1>

                <p>
                    KAYTOW is a space for people to meet,
                    discover meaningful connections and
                    explore relationships without borders.
                </p>

                <Link to="/register" className="about-button">
                    Find Your Connection
                </Link>
            </section>

            <section className="about-story">
                <div>
                    <p className="about-label">OUR PURPOSE</p>
                    <h2>A place for connections that matter.</h2>
                </div>

                <p>
                    We believe meaningful connections can begin
                    anywhere. Sometimes you're looking for love.
                    Sometimes you're interested in dating.
                    And sometimes, all you want is a genuine
                    friendship.

                    <br /><br />

                    KAYTOW brings these possibilities together
                    in one place, giving people the freedom to
                    connect in ways that feel right for them.
                </p>
            </section>

            <section className="about-values">
                <div className="about-section-heading">
                    <p className="about-label">WHAT MATTERS TO US</p>
                    <h2>Built around meaningful connections.</h2>
                </div>

                <div className="about-values-grid">

                    <article>
                        <span>01</span>
                        <h3>Connection without borders</h3>
                        <p>
                            Discover people nearby or meet
                            someone from another part of
                            the world.
                        </p>
                    </article>

                    <article>
                        <span>02</span>
                        <h3>Your intentions matter</h3>
                        <p>
                            Choose whether you're interested
                            in love, dating or friendship.
                        </p>
                    </article>

                    <article>
                        <span>03</span>
                        <h3>Safety and respect</h3>
                        <p>
                            We believe people deserve a
                            respectful experience, with
                            tools to help protect themselves.
                        </p>
                    </article>

                    <article>
                        <span>04</span>
                        <h3>Be yourself</h3>
                        <p>
                            Create a profile that reflects
                            who you are and the connections
                            you hope to find.
                        </p>
                    </article>

                </div>
            </section>

            <section className="about-cta">
                <p className="about-label">YOUR STORY STARTS HERE</p>
                <h2>Every connection has a beginning.</h2>
                <p>
                    Take the first step and discover
                    what's possible.
                </p>
                <Link to="/register" className="about-button">
                    Join KAYTOW
                </Link>
            </section>

        </main>
    )
}

export default About
