import { BrowserRouter, Routes, Route } from 'react-router-dom';

import Landing from './pages/landing.jsx';
import Auth from './pages/auth.jsx';
import { AuthProvider } from './contexts/AuthContexts.jsx';
import VideoMeet from './pages/VideoMeet.jsx';
import Dashboard from './pages/Dashboard.jsx';


function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/:url" element={<VideoMeet />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
