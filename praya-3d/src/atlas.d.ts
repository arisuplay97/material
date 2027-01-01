export function atlas(gerunung?: { lat: number; lng: number }): {
  id: string;
  type: 'custom';
  renderingMode: '3d';
  render: (...args: unknown[]) => void;
};
