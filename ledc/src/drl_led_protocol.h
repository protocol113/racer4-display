#pragma once
#include <stdint.h>

#define DRL_RPC 136
#define DRL_RPC_VERSION 2
#define DRL_RPC_REPLY_SIZE 13
#define DRL_RPC_MAX 64

#define DRL_RPC_DRIVER_WAIT_MS 2000u
#define DRL_RPC_REPLY_WAIT_MS 2300u
#define DRL_RPC_TOTAL_WAIT_MS 8000u

#define DRL_FILE_PUBLISH_WAIT_MS 45000u
#define DRL_FILE_PUBLISH_REPLY_WAIT_MS 46000u
enum {
    DRL_OK,
    DRL_BAD_REQUEST,
    DRL_CONFLICT,
    DRL_VERIFY_FAILED,
    DRL_UNSUPPORTED,
    DRL_BUSY = 8,
    DRL_TIMEOUT = 9
};

static inline int drlAdvanceTarget(const uint8_t *r, uint8_t *expected, uint8_t *target)
{
    if (r[10] != 1)
        return 0;
    if (r[6] == 2 && r[7] <= 69) {
        *expected = r[7];
        *target = r[7] == 69 ? 3 : r[7] + 1;
        return 1;
    }
    if (r[6] == 1 && r[9] && r[8] < r[9] && r[9] <= 32) {
        *expected = r[8];
        *target = r[8] + 1 < r[9] ? r[8] + 1 : 0;
        return 1;
    }
    return 0;
}
