export interface User {
  id: number;
  name: string;
  username: string;
  email: string;
  phone: string;
  website: string;
  company: {
    name: string;
    catchPhrase: string;
    bs: string;
  };
  address: {
    street: string;
    suite: string;
    city: string;
    zipcode: string;
  };
}

export interface BenchmarkResult {
  operation: string;
  objectTime: number;
  mapTime: number;
  winner: 'object' | 'map' | 'tie';
  iterations: number;
}

export interface PerformanceLog {
  id: string;
  timestamp: number;
  operation: string;
  objectTime: number;
  mapTime: number;
  detail: string;
}
