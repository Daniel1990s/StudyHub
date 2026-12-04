import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeToggle } from '@/components/common/theme-toggle';
import { EmptyState } from '@/components/ui/empty-state';
import { LoginPage } from '@/pages/auth/LoginPage';
import { BookOpen } from 'lucide-react';

describe('UI Components & Theme Switching', () => {
  it('toggles between light and dark themes', () => {
    render(<ThemeToggle />);
    const btn = screen.getByRole('button', { name: /switch to/i });
    const initialLabel = btn.getAttribute('aria-label');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-label')).not.toBe(initialLabel);
  });

  it('renders EmptyState with title and description', () => {
    render(
      <EmptyState
        icon={BookOpen}
        title="No resources yet"
        description="Upload study materials to share with peers."
      />
    );
    expect(screen.getByText('No resources yet')).toBeInTheDocument();
    expect(screen.getByText('Upload study materials to share with peers.')).toBeInTheDocument();
  });

  it('validates login form on empty submit', async () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
  });
});
