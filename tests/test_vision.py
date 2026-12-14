import unittest
import importlib.util

@unittest.skipUnless(importlib.util.find_spec("cv2"),"Install requirements.txt for vision tests")
class Vision(unittest.TestCase):
    def test_low_score_needs_pixel_support(self):
        import numpy as np
        from ink import recover
        seg=np.zeros((200,400),dtype=np.float32)
        box=dict(x=30,y=40,w=140,h=30,score=.30)
        self.assertEqual(recover([box],seg,.33),[])
        seg[49:60,45:150]=.90
        self.assertTrue(recover([box],seg,.33)[0]["rescuedLine"])
        self.assertEqual(recover([box],seg,.60),[])
        other=dict(x=1,y=1,w=20,h=18,score=.86)
        self.assertEqual(recover([box,other],seg,.33),[other])

    def test_empty_page_needs_no_private_templates(self):
        import numpy as np
        from imprint import expand
        self.assertEqual(expand(np.full((256,256),255,dtype=np.uint8),[]),[])
