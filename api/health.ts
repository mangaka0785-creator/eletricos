interface VercelRequestLike {
  method?: string;
}

interface VercelResponseLike {
  status(code: number): VercelResponseLike;
  json(body: unknown): void;
}

export default function handler(_req: VercelRequestLike, res: VercelResponseLike): void {
  res.status(200).json({status: 'ok'});
}
