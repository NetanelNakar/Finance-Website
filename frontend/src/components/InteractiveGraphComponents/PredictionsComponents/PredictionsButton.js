import React from 'react';
import './PredictionsButton.css'; 

export default function PredictionsButton({ onClick, isActive }) {
  // Use a template literal to conditionally apply the '--active' class
  const buttonClass = `predictions-button ${isActive ? 'predictions-button--active' : ''}`;

  return (
    <button
      onClick={onClick}
      className={buttonClass}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 3v18h18" />
        <path d="M18.7 8l-5.1 5.2-2.8-2.7L7 14.3" />
      </svg>
      Predictions
    </button>
  );
}