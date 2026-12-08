import { Link, useNavigate } from "react-router-dom";
import React, { useState, useEffect } from 'react';
import AOS from 'aos';
import 'aos/dist/aos.css';
import { AuthAPI } from '../api.js';
import './Auth.css';

const SignUp = () => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [retypePassword, setRetypePassword] = useState('');
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  // AOS Animations
  useEffect(() => {
    AOS.init();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    setIsLoading(true);

    if(password !== retypePassword) {
      setMessage("Passwords do not match.");
      setIsLoading(false);
      return;
    }

    try {
      const response = await AuthAPI.signUp({
        username,
        email,
        password
      });

      setMessage(response?.message || 'Sign Up successful!');
      setUsername('');
      setEmail('');
      setPassword('');
      setRetypePassword('');

      setTimeout(() => {
        navigate('/login');
      }, 1000);

    } catch (error) {
      setMessage(error.message || 'Sign Up failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="App">
      <div className="App-body signup-form">
        <div className="dotted-bg" aria-hidden="true" />
        <div className='container container-2 auth-column' data-aos="zoom-in-up">
          <div className="auth-brand">
            <p className="auth-logo">SplitRoof</p>
            <p className="auth-tagline">Split rent, bills and groceries fairly with your housemates.</p>
          </div>

          <div className="form-container">
            <h1 className="auth-title">Create your account</h1>

            {message && (
              <p className={`info-box ${message.includes('successful') ? '' : 'error'}`}>
                {message}
              </p>
            )}

            <form onSubmit={handleSubmit}>
              <div className='form-group'>
                <label htmlFor="signup-username">Username</label>
                <input
                  id="signup-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder='Username'
                  autoComplete="username"
                  required
                />
              </div>

              <div className='form-group'>
                <label htmlFor="signup-email">Email</label>
                <input
                  id="signup-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder='Email'
                  autoComplete="email"
                  required
                />
              </div>

              <div className='form-group'>
                <label htmlFor="signup-password">Password</label>
                <input
                  id="signup-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder='Password'
                  autoComplete="new-password"
                  required
                />
              </div>

              <div className='form-group'>
                <label htmlFor="signup-retype-password">Retype Password</label>
                <input
                  id="signup-retype-password"
                  type="password"
                  value={retypePassword}
                  onChange={(e) => setRetypePassword(e.target.value)}
                  placeholder='Retype Password'
                  autoComplete="new-password"
                  required
                />
              </div>

              <button className='frontend-button button-primary' type='submit' disabled={isLoading}>
                {isLoading ? 'Signing Up...' : 'Sign Up'}
              </button>

              <p className="auth-switch">Already have an account? <Link to="/login">Login</Link></p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignUp;