export class DataError extends Error {
  code: string;
  status?: number;

  constructor(code: string, status?: number) {
    super(code);
    this.name = "DataError";
    this.code = code;
    this.status = status;
  }
}
