/** Tipos mínimos do pacote `compression` (o @types oficial arrasta o Express 4 para a raiz do monorepo) */
declare module 'compression' {
  import type { RequestHandler, Request, Response } from 'express';
  type Filter = (req: Request, res: Response) => boolean;
  function compression(opts?: { threshold?: number | string; level?: number; filter?: Filter }): RequestHandler;
  namespace compression {
    const filter: Filter;
  }
  export = compression;
}
