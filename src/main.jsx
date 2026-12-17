import { Component } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp } from './state/app.jsx';
import { QuestionDialog, Toasts } from './components/ui.jsx';
import Shell from './components/Shell.jsx';

const page = (load) => async () => ({ Component: (await load()).default });

const router = createHashRouter([
  {
    element: <Shell />,
    errorElement: <Crash />,
    hydrateFallbackElement: <div />,
    children: [
      { path: '/', lazy: page(() => import('./pages/Dashboard.jsx')) },
      { path: '/upload', lazy: page(() => import('./pages/Upload.jsx')) },
      { path: '/library', lazy: page(() => import('./pages/Library.jsx')) },
      { path: '/editor/:id', lazy: page(() => import('./pages/Editor.jsx')) },
      { path: '/motion/:id?', lazy: page(() => import('./pages/Motion.jsx')) },
      { path: '/videos', lazy: page(() => import('./pages/Videos.jsx')) },
      { path: '/videos/:id', lazy: page(() => import('./pages/Preview.jsx')) },
      { path: '/settings', lazy: page(() => import('./pages/Settings.jsx')) },
      { path: '*', element: <NotFound /> },
    ],
  },
  { path: '/studio/:id?', lazy: page(() => import('./pages/Studio.jsx')), errorElement: <Crash />, hydrateFallbackElement: <div /> },
]);

function NotFound() {
  return <main className="p-10"><h1 className="text-2xl font-bold">There is no page here</h1><a className="mt-3 inline-block text-blue underline" href="#/">Go to the dashboard</a></main>;
}

function Crash() {
  return (
    <main className="mx-auto max-w-lg p-10">
      <h1 className="text-2xl font-bold">This page stopped working</h1>
      <p className="mt-2 text-mute">Your scripts and recordings are safe on this device. Reload to carry on.</p>
      <button className="mt-5 h-11 rounded-lg bg-violet px-4 font-semibold" onClick={() => { location.hash = '#/'; location.reload(); }}>Reload the app</button>
    </main>
  );
}

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <Crash /> : this.props.children;
  }
}

function App() {
  const { settings, user } = useApp();
  if (!settings || user === undefined) return null;
  return <RouterProvider router={router} />;
}

createRoot(document.getElementById('root')).render(
  <Boundary>
    <AppProvider>
      <App />
      <Toasts />
      <QuestionDialog />
    </AppProvider>
  </Boundary>,
);
