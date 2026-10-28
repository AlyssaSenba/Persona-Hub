import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Pet from './Pet';
import { createWebLab } from './webLab';
import './styles.css';

window.lab = createWebLab();

const isPet = new URLSearchParams(window.location.search).has('pet');
if (isPet) document.body.classList.add('pet-mode');

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <StrictMode>{isPet ? <Pet /> : <App />}</StrictMode>,
);
