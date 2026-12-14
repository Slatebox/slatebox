// The pairing address as a QR code and as text: scanned with a phone's camera, it opens
// https://<server>/mobile, which opens this server in the Slatebox phone app. No secret in it.
import React, { useMemo } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { qrSvg } from '../../../api/common/qr-svg.mjs'
import { MONO } from '../../common/AccountLayout'

export default function PairCode({ url }) {
  const code = useMemo(() => qrSvg(url), [url])
  return (
    <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }} data-phones-pair="">
      <Box component="svg" viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={`QR code for ${url}`}
        sx={{ width: 168, height: 168, background: '#fff', borderRadius: 1, border: '1px solid', borderColor: 'divider', shapeRendering: 'crispEdges' }}>
        <path d={code.path} fill="#000" />
      </Box>
      <Box sx={{ minWidth: 200, flex: 1 }}>
        <Typography>{"Scan with your phone's camera, then tap Open in Slatebox."}</Typography>
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            mt: 1
          }}>
          {'Or type this address in the app: '}
          <Box component="span" sx={{ fontFamily: MONO }} data-phones-pair-url="">{url}</Box>
        </Typography>
      </Box>
    </Box>
  );
}
