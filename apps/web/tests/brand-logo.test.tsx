import { render, screen } from '@testing-library/react';
import { BrandLogo, BrandMark } from '../components/brand-logo';

describe('Brand identity', () => {
  it('renders an inline SVG mark', () => {
    const { container } = render(<BrandMark size={32} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('width', '32');
    expect(svg).toHaveAttribute('height', '32');
  });

  it('renders the ProcureFlow wordmark and tagline', () => {
    render(<BrandLogo />);
    expect(screen.getByText('Procure')).toBeInTheDocument();
    expect(screen.getByText('Flow')).toBeInTheDocument();
    expect(screen.getByText('Procurement control')).toBeInTheDocument();
  });
});
