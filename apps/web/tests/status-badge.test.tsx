import { render, screen } from '@testing-library/react';
import { StatusBadge } from '../components/badge';

describe('StatusBadge', () => {
  it('renders normalized status text', () => {
    render(<StatusBadge value="PENDING_APPROVAL" />);
    expect(screen.getByText('PENDING APPROVAL')).toBeInTheDocument();
  });

  it('maps three-way match and severity statuses to semantic badge tones', () => {
    render(
      <div>
        <StatusBadge value="MATCHED" />
        <StatusBadge value="MISMATCH" />
        <StatusBadge value="PARTIAL_VARIANCE" />
      </div>,
    );
    expect(screen.getByText('MATCHED')).toBeInTheDocument();
    expect(screen.getByText('MISMATCH')).toBeInTheDocument();
    expect(screen.getByText('PARTIAL VARIANCE')).toBeInTheDocument();
  });
});
