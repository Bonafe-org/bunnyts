#include <stddef.h>

#if defined(_WIN32)
__declspec(dllexport)
#endif
double sum_squares(const double *values, size_t length) {
  double total = 0;
  for (size_t i = 0; i < length; i++) total += values[i] * values[i];
  return total;
}
