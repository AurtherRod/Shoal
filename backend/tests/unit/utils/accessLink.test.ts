import { generateAccessLink } from '../../../src/utils/accessLink';

describe('generateAccessLink', () => {
  describe('with domain configured', () => {
    it('generates https link with app-workspace subdomain', () => {
      const link = generateAccessLink(
        'twenty',
        'john-doe',
        'example.com',
        '192.168.1.1',
        3000,
      );
      expect(link).toBe('https://twenty-john-doe.example.com');
    });

    it('ignores serverIpv4 and applicationPort when domain is set', () => {
      const link = generateAccessLink(
        'chatwoot',
        'workspace-slug',
        'myplatform.io',
        '10.0.0.5',
        8080,
      );
      expect(link).toBe('https://chatwoot-workspace-slug.myplatform.io');
    });
  });

  describe('without domain configured', () => {
    it('generates http link with IP and port when domain is undefined', () => {
      const link = generateAccessLink(
        'twenty',
        'john-doe',
        undefined,
        '203.0.113.10',
        3000,
      );
      expect(link).toBe('http://203.0.113.10:3000');
    });

    it('generates http link with IP and port when domain is empty string', () => {
      // Empty string is falsy, so treated as "no domain"
      const link = generateAccessLink(
        'chatwoot',
        'workspace-slug',
        '',
        '192.168.0.1',
        8080,
      );
      expect(link).toBe('http://192.168.0.1:8080');
    });

    it('handles port at lower boundary (1024)', () => {
      const link = generateAccessLink(
        'app',
        'ws',
        undefined,
        '10.0.0.1',
        1024,
      );
      expect(link).toBe('http://10.0.0.1:1024');
    });

    it('handles port at upper boundary (65535)', () => {
      const link = generateAccessLink(
        'app',
        'ws',
        undefined,
        '10.0.0.1',
        65535,
      );
      expect(link).toBe('http://10.0.0.1:65535');
    });
  });
});
