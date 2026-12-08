import React, { useState, useEffect } from 'react';
import AOS from 'aos';
import 'aos/dist/aos.css';
import { useNavigate, Link } from 'react-router-dom';
import { AuthAPI } from '../api.js';
import './Auth.css';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

    try {
      await AuthAPI.login({
        email,
        password
      });

      setMessage('Login successful! Redirecting...');

      setTimeout(() => {
        navigate('/dashboard');
      }, 1000);

    } catch (error) {
      setMessage(error.message || 'Login failed. Please check your credentials.');
      setIsLoading(false);
    }
  };

  return (
    <div className="App">
      <div className="App-body login-form">
        <div className="dotted-bg" aria-hidden="true" />
        <div className='container container-2 auth-column' data-aos="zoom-in-up">
          <div className="auth-brand">
            <p className="auth-logo">SplitRoof</p>
            <p className="auth-tagline">Split rent, bills and groceries fairly with your housemates.</p>
          </div>

          <div className="form-container">
            <h1 className="auth-title">Log in</h1>

            {message && (
              <p className={`info-box ${message.includes('successful') ? '' : 'error'}`}>
                {message}
              </p>
            )}

            <form onSubmit={handleSubmit}>
              <div className='form-group'>
                <label htmlFor="login-email">Email</label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder='Email'
                  autoComplete="email"
                  required
                />
              </div>

              <div className='form-group'>
                <label htmlFor="login-password">Password</label>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder='Password'
                  autoComplete="current-password"
                  required
                />
              </div>

              <button className='frontend-button button-primary' type='submit' disabled={isLoading}>
                {isLoading ? 'Logging in...' : 'Login'}
              </button>

              <p className="auth-switch">Don't have an account? <Link to="/signup">Sign up</Link></p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;