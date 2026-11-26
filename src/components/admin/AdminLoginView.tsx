import React from 'react';
import { AdministrativeUnit, UserSession } from '../../types';
import { AuthModal } from '../auth/AuthModal';

interface AdminLoginViewProps {
  institutions: AdministrativeUnit[];
  onLoginSuccess: (session: UserSession) => void;
  onCancel: () => void;
  lang?: 'bn' | 'en';
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({
  onLoginSuccess,
  onCancel,
  lang = 'bn',
}) => {
  return (
    <AuthModal
      isOpen={true}
      initialTab="admin_login"
      onClose={onCancel}
      onAuthSuccess={onLoginSuccess}
      lang={lang}
    />
  );
};
