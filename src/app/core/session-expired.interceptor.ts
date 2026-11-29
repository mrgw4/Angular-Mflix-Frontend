import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import {
  sessionExpiredEventName,
  SessionExpiredError,
} from './auth-api';

export const sessionExpiredInterceptor: HttpInterceptorFn = (request, next) =>
  next(request).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        request.headers.has('Authorization')
      ) {
        window.dispatchEvent(new Event(sessionExpiredEventName));
        return throwError(() => new SessionExpiredError());
      }

      return throwError(() => error);
    }),
  );
