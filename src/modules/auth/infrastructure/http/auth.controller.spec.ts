import { AuthController } from './auth.controller';

describe('AuthController', () => {
  it('signs a project HS384 JWT token via JwtService', () => {
    const jwtService = {
      sign: jest.fn(() => 'signed-hs384-jwt'),
    };
    const controller = new AuthController(jwtService as any);

    const res = controller.getToken({ projectName: 'rifaexpress' });

    expect(jwtService.sign).toHaveBeenCalledWith(
      { projectName: 'rifaexpress' },
      { algorithm: 'HS384' },
    );
    expect(res).toEqual(
      expect.objectContaining({
        success: true,
        data: 'signed-hs384-jwt',
      }),
    );
  });
});
