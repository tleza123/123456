import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ConfigProvider } from './contexts/ConfigContext';
import { LightboxProvider } from './contexts/LightboxContext';
import { LightboxModal } from './components/layout/LightboxModal';
import { NavProgressBar } from './components/layout/NavProgressBar';
import { AppRoutes } from './router';

export const App: React.FC = () => {
  return (
    <ConfigProvider>
      <AuthProvider>
        <LightboxProvider>
          <BrowserRouter>
            <NavProgressBar />
            <AppRoutes />
            <LightboxModal />
          </BrowserRouter>
        </LightboxProvider>
      </AuthProvider>
    </ConfigProvider>
  );
};

export default App;
